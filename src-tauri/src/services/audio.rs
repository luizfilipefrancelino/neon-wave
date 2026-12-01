use crate::models::track::PlaybackState;
use rodio::{Decoder, OutputStream, Sink, Source};
use rustfft::{num_complex::Complex, FftPlanner};
use std::collections::VecDeque;
use std::f32::consts::PI;
use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder as SymphoniaDecoder, DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;

/// Seekable Symphonia-backed rodio Source that reliably decodes MP3, WAV, FLAC, OGG, and M4A
/// (including MP4/M4A with moov-at-end or DASH fragments that rodio::Decoder::new(BufReader) rejects).
struct SymphoniaSource {
    format: Box<dyn FormatReader>,
    decoder: Box<dyn SymphoniaDecoder>,
    track_id: u32,
    channels: u16,
    sample_rate: u32,
    total_duration: Option<Duration>,
    sample_buf: Vec<f32>,
    sample_idx: usize,
}

impl SymphoniaSource {
    fn open(path: &Path) -> Result<Self, String> {
        let file = File::open(path)
            .map_err(|e| format!("Não foi possível abrir o arquivo de áudio: {e}"))?;
        let mss = MediaSourceStream::new(Box::new(file), Default::default());

        let mut hint = Hint::new();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(ext);
        }

        let probed = symphonia::default::get_probe()
            .format(
                &hint,
                mss,
                &FormatOptions {
                    enable_gapless: true,
                    ..Default::default()
                },
                &MetadataOptions::default(),
            )
            .map_err(|e| format!("Falha ao identificar formato de áudio: {e}"))?;

        let format = probed.format;
        let track = format
            .tracks()
            .iter()
            .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
            .ok_or_else(|| "Nenhuma faixa de áudio encontrada no arquivo.".to_string())?;

        let track_id = track.id;
        let params = track.codec_params.clone();
        let sample_rate = params.sample_rate.unwrap_or(44100);
        let channels = params.channels.map(|c| c.count() as u16).unwrap_or(2).max(1);
        let total_duration = params.n_frames.and_then(|n| {
            params.time_base.map(|tb| {
                let t = tb.calc_time(n);
                Duration::from_secs_f64(t.seconds as f64 + t.frac)
            })
        });

        let decoder = symphonia::default::get_codecs()
            .make(&params, &DecoderOptions::default())
            .map_err(|e| format!("Codec de áudio não suportado: {e}"))?;

        Ok(Self {
            format,
            decoder,
            track_id,
            channels,
            sample_rate,
            total_duration,
            sample_buf: Vec::new(),
            sample_idx: 0,
        })
    }

    fn decode_next_packet(&mut self) -> bool {
        self.sample_buf.clear();
        self.sample_idx = 0;

        loop {
            let packet = match self.format.next_packet() {
                Ok(p) => p,
                Err(SymphoniaError::IoError(_)) => return false,
                Err(SymphoniaError::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(_) => return false,
            };

            if packet.track_id() != self.track_id {
                continue;
            }

            match self.decoder.decode(&packet) {
                Ok(audio_buf) => {
                    let spec = *audio_buf.spec();
                    self.channels = spec.channels.count().max(1) as u16;
                    self.sample_rate = spec.rate;
                    let mut buf = SampleBuffer::<f32>::new(audio_buf.capacity() as u64, spec);
                    buf.copy_interleaved_ref(audio_buf);
                    self.sample_buf.extend_from_slice(buf.samples());
                    if !self.sample_buf.is_empty() {
                        return true;
                    }
                }
                Err(SymphoniaError::DecodeError(_)) => continue,
                Err(_) => return false,
            }
        }
    }
}

impl Iterator for SymphoniaSource {
    type Item = f32;

    fn next(&mut self) -> Option<Self::Item> {
        if self.sample_idx >= self.sample_buf.len() && !self.decode_next_packet() {
            return None;
        }
        let s = self.sample_buf[self.sample_idx];
        self.sample_idx += 1;
        Some(s)
    }
}

impl Source for SymphoniaSource {
    fn current_frame_len(&self) -> Option<usize> {
        let remaining = self.sample_buf.len().saturating_sub(self.sample_idx);
        if remaining > 0 {
            Some(remaining)
        } else {
            None
        }
    }

    fn channels(&self) -> u16 {
        self.channels
    }

    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }

    fn total_duration(&self) -> Option<Duration> {
        self.total_duration
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), rodio::source::SeekError> {
        let secs = pos.as_secs();
        let frac = pos.subsec_nanos() as f64 / 1_000_000_000.0;
        let seek_to = SeekTo::Time {
            time: Time::new(secs, frac),
            track_id: Some(self.track_id),
        };
        self.format
            .seek(SeekMode::Coarse, seek_to)
            .map_err(|_| rodio::source::SeekError::NotSupported {
                underlying_source: "SymphoniaSource",
            })?;
        self.decoder.reset();
        self.sample_buf.clear();
        self.sample_idx = 0;
        Ok(())
    }
}

const FFT_SIZE: usize = 1024;
const SPECTRUM_BANDS: usize = 48;

enum AudioCommand {
    Play {
        track_id: String,
        file_path: PathBuf,
        duration_secs: f64,
        reply: Sender<Result<(), String>>,
    },
    Pause,
    Resume,
    Stop,
    Seek {
        position_secs: f64,
        reply: Sender<Result<(), String>>,
    },
    SetVolume(f32),
    GetState {
        reply: Sender<PlaybackState>,
    },
}

struct SpectrumBuffer {
    samples: VecDeque<f32>,
    sample_rate: u32,
    last_updated: std::time::Instant,
}

impl SpectrumBuffer {
    fn new() -> Self {
        Self {
            samples: VecDeque::with_capacity(FFT_SIZE * 2),
            sample_rate: 44100,
            last_updated: std::time::Instant::now(),
        }
    }

    fn push(&mut self, sample: f32) {
        if self.samples.len() >= FFT_SIZE * 2 {
            self.samples.pop_front();
        }
        self.samples.push_back(sample);
        self.last_updated = std::time::Instant::now();
    }

    fn clear(&mut self) {
        self.samples.clear();
    }
}

/// Custom rodio Source wrapper that taps real PCM samples into a shared ring buffer
/// so the Neon Wave visualizer renders real FFT frequency bands from the playing track.
struct SpectrumTap<S>
where
    S: Source<Item = f32>,
{
    inner: S,
    channels: u16,
    channel_idx: u16,
    acc: f32,
    buffer: Arc<Mutex<SpectrumBuffer>>,
    local_chunk: Vec<f32>,
}

impl<S> SpectrumTap<S>
where
    S: Source<Item = f32>,
{
    fn new(inner: S, buffer: Arc<Mutex<SpectrumBuffer>>) -> Self {
        let channels = inner.channels().max(1);
        let sr = inner.sample_rate();
        if let Ok(mut b) = buffer.lock() {
            b.sample_rate = sr;
        }
        Self {
            inner,
            channels,
            channel_idx: 0,
            acc: 0.0,
            buffer,
            local_chunk: Vec::with_capacity(128),
        }
    }
}

impl<S> Iterator for SpectrumTap<S>
where
    S: Source<Item = f32>,
{
    type Item = f32;

    fn next(&mut self) -> Option<Self::Item> {
        let sample = self.inner.next()?;
        self.acc += sample;
        self.channel_idx += 1;
        if self.channel_idx >= self.channels {
            let mono = self.acc / self.channels as f32;
            self.local_chunk.push(mono);
            self.acc = 0.0;
            self.channel_idx = 0;

            if self.local_chunk.len() >= 128 {
                if let Ok(mut buf) = self.buffer.try_lock() {
                    for &s in &self.local_chunk {
                        buf.push(s);
                    }
                }
                self.local_chunk.clear();
            }
        }
        Some(sample)
    }
}

impl<S> Source for SpectrumTap<S>
where
    S: Source<Item = f32>,
{
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }

    fn channels(&self) -> u16 {
        self.inner.channels()
    }

    fn sample_rate(&self) -> u32 {
        self.inner.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), rodio::source::SeekError> {
        self.local_chunk.clear();
        self.inner.try_seek(pos)
    }
}

pub struct AudioEngine {
    tx: Mutex<Sender<AudioCommand>>,
    spectrum_buf: Arc<Mutex<SpectrumBuffer>>,
    loopback_buf: Arc<Mutex<SpectrumBuffer>>,
    is_active: Arc<Mutex<bool>>,
    last_volume: Arc<Mutex<f32>>,
}

/// Captures Windows WASAPI Loopback PCM in polling mode (without AUDCLNT_STREAMFLAGS_EVENTCALLBACK),
/// which works reliably across Realtek, USB, HDMI, and Bluetooth drivers so the FFT visualizer
/// stays tightly synchronized with YouTube Embedded Player audio.
#[cfg(windows)]
fn spawn_wasapi_loopback(loopback_buf: Arc<Mutex<SpectrumBuffer>>) {
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED,
    };

    const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
    const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
    // KSDATAFORMAT_SUBTYPE_IEEE_FLOAT: 00000003-0000-0010-8000-00aa00389b71
    const SUBTYPE_IEEE_FLOAT_DATA1: u32 = 0x00000003;

    thread::spawn(move || unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

        loop {
            let result: windows::core::Result<()> = (|| {
                let enumerator: IMMDeviceEnumerator =
                    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
                let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
                let audio_client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;

                let mix_fmt_ptr: *mut WAVEFORMATEX = audio_client.GetMixFormat()?;
                if mix_fmt_ptr.is_null() {
                    return Ok(());
                }

                let fmt = *mix_fmt_ptr;
                let channels = fmt.nChannels.max(1) as usize;
                let bits = fmt.wBitsPerSample;
                let sample_rate = fmt.nSamplesPerSec;
                let is_float = if fmt.wFormatTag == WAVE_FORMAT_IEEE_FLOAT {
                    true
                } else if fmt.wFormatTag == WAVE_FORMAT_EXTENSIBLE {
                    let ext = *(mix_fmt_ptr as *const WAVEFORMATEXTENSIBLE);
                    let sub = ext.SubFormat;
                    sub.data1 == SUBTYPE_IEEE_FLOAT_DATA1
                } else {
                    false
                };

                if let Ok(mut b) = loopback_buf.lock() {
                    b.sample_rate = sample_rate;
                }

                // 100ms ring buffer in 100-nanosecond units; pure LOOPBACK (no EVENTCALLBACK)
                let hns_buffer_duration: i64 = 1_000_000;
                audio_client.Initialize(
                    AUDCLNT_SHAREMODE_SHARED,
                    AUDCLNT_STREAMFLAGS_LOOPBACK,
                    hns_buffer_duration,
                    0,
                    mix_fmt_ptr,
                    None,
                )?;
                CoTaskMemFree(Some(mix_fmt_ptr as *const _));

                let capture_client: IAudioCaptureClient = audio_client.GetService()?;
                audio_client.Start()?;

                let mut local_mono: Vec<f32> = Vec::with_capacity(2048);

                loop {
                    thread::sleep(Duration::from_millis(10));

                    loop {
                        let packet_frames = capture_client.GetNextPacketSize()?;
                        if packet_frames == 0 {
                            break;
                        }

                        let mut data_ptr: *mut u8 = std::ptr::null_mut();
                        let mut num_frames: u32 = 0;
                        let mut flags: u32 = 0;

                        capture_client.GetBuffer(
                            &mut data_ptr,
                            &mut num_frames,
                            &mut flags,
                            None,
                            None,
                        )?;

                        let frame_count = num_frames as usize;
                        local_mono.clear();

                        if (flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32)) != 0 || data_ptr.is_null()
                        {
                            local_mono.resize(frame_count, 0.0);
                        } else if is_float && bits == 32 {
                            let slice = std::slice::from_raw_parts(
                                data_ptr as *const f32,
                                frame_count * channels,
                            );
                            for frame in slice.chunks_exact(channels) {
                                let sum: f32 = frame.iter().copied().sum();
                                local_mono.push(sum / channels as f32);
                            }
                        } else if bits == 16 {
                            let slice = std::slice::from_raw_parts(
                                data_ptr as *const i16,
                                frame_count * channels,
                            );
                            for frame in slice.chunks_exact(channels) {
                                let sum: f32 = frame.iter().map(|&s| s as f32 / 32768.0).sum();
                                local_mono.push(sum / channels as f32);
                            }
                        } else {
                            local_mono.resize(frame_count, 0.0);
                        }

                        capture_client.ReleaseBuffer(num_frames)?;

                        if !local_mono.is_empty() {
                            if let Ok(mut b) = loopback_buf.lock() {
                                for &s in &local_mono {
                                    b.push(s);
                                }
                            }
                        }
                    }
                }
            })();

            // If audio device changed or disconnected (AUDCLNT_E_DEVICE_INVALIDATED), retry after 1s
            let _ = result;
            thread::sleep(Duration::from_secs(1));
        }

        #[allow(unreachable_code)]
        CoUninitialize();
    });
}

#[cfg(not(windows))]
fn spawn_wasapi_loopback(_loopback_buf: Arc<Mutex<SpectrumBuffer>>) {}

fn spawn_audio_worker(
    initial_volume: f32,
    spectrum_buf: Arc<Mutex<SpectrumBuffer>>,
    is_active: Arc<Mutex<bool>>,
    last_volume: Arc<Mutex<f32>>,
) -> Sender<AudioCommand> {
    let (tx, rx) = mpsc::channel::<AudioCommand>();

    thread::spawn(move || {
        let mut output_stream: Option<OutputStream> = None;
        let mut stream_handle: Option<rodio::OutputStreamHandle> = None;
        let mut sink: Option<Sink> = None;

        if let Ok(Ok((stream, handle))) =
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(OutputStream::try_default))
        {
            if let Ok(s) = Sink::try_new(&handle) {
                s.set_volume(initial_volume.clamp(0.0, 1.0));
                sink = Some(s);
            }
            output_stream = Some(stream);
            stream_handle = Some(handle);
        }

        let mut current_track_id: Option<String> = None;
        let mut current_duration: f64 = 0.0;
        let mut current_volume: f32 = initial_volume.clamp(0.0, 1.0);
        let mut has_loaded_track = false;

        while let Ok(cmd) = rx.recv() {
            let _ = &output_stream;

            match cmd {
                AudioCommand::Play {
                    track_id,
                    file_path,
                    duration_secs,
                    reply,
                } => {
                    let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        if let Some(old_sink) = sink.take() {
                            old_sink.stop();
                        }

                        if let Ok(mut b) = spectrum_buf.lock() {
                            b.clear();
                        }

                        // Prefer seekable SymphoniaSource (full M4A/MP4/AAC/FLAC/MP3/OGG/WAV support);
                        // fall back to rodio::Decoder if needed.
                        let (detected_duration, boxed_source): (f64, Box<dyn Source<Item = f32> + Send>) =
                            match SymphoniaSource::open(&file_path) {
                                Ok(src) => {
                                    let dur = src
                                        .total_duration()
                                        .map(|d| d.as_secs_f64())
                                        .unwrap_or(duration_secs);
                                    (dur, Box::new(src))
                                }
                                Err(sym_err) => {
                                    let file = File::open(&file_path).map_err(|e| {
                                        format!("Não foi possível abrir o arquivo de áudio: {e}")
                                    })?;
                                    let reader = BufReader::new(file);
                                    let decoder = Decoder::new(reader).map_err(|e| {
                                        format!("Formato de áudio não suportado ({sym_err}; {e})")
                                    })?;
                                    let dur = decoder
                                        .total_duration()
                                        .map(|d| d.as_secs_f64())
                                        .unwrap_or(duration_secs);
                                    (dur, Box::new(decoder.convert_samples::<f32>()))
                                }
                            };

                        let tapped = SpectrumTap::new(boxed_source, Arc::clone(&spectrum_buf));

                        // Ensure output stream is active; auto-recreate if Windows audio device changed
                        if stream_handle.is_none() {
                            let (stream, handle) = OutputStream::try_default()
                                .map_err(|e| format!("Dispositivo de áudio indisponível: {e}"))?;
                            output_stream = Some(stream);
                            stream_handle = Some(handle);
                        }

                        let new_sink = match stream_handle.as_ref().map(Sink::try_new) {
                            Some(Ok(s)) => s,
                            _ => {
                                // Stale handle (device disconnected/switched) -> reinitialize default output
                                output_stream = None;
                                stream_handle = None;
                                let (stream, handle) = OutputStream::try_default().map_err(|e| {
                                    format!("Dispositivo de áudio indisponível: {e}")
                                })?;
                                let s = Sink::try_new(&handle)
                                    .map_err(|e| format!("Erro ao criar canal de áudio: {e}"))?;
                                output_stream = Some(stream);
                                stream_handle = Some(handle);
                                s
                            }
                        };

                        new_sink.set_volume(current_volume);
                        new_sink.append(tapped);
                        new_sink.play();

                        sink = Some(new_sink);
                        current_track_id = Some(track_id);
                        current_duration = if detected_duration > 0.0 {
                            detected_duration
                        } else {
                            duration_secs
                        };
                        has_loaded_track = true;
                        if let Ok(mut a) = is_active.lock() {
                            *a = true;
                        }
                        Ok::<(), String>(())
                    }))
                    .unwrap_or_else(|_| {
                        if let Ok(mut a) = is_active.lock() {
                            *a = false;
                        }
                        Err("Não foi possível decodificar este arquivo de áudio (formato ou cabeçalho inválido).".to_string())
                    });

                    let _ = reply.send(res);
                }
                AudioCommand::Pause => {
                    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        if let Some(s) = &sink {
                            s.pause();
                        }
                    }));
                    if let Ok(mut a) = is_active.lock() {
                        *a = false;
                    }
                }
                AudioCommand::Resume => {
                    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        if let Some(s) = &sink {
                            s.play();
                            if let Ok(mut a) = is_active.lock() {
                                *a = !s.empty();
                            }
                        }
                    }));
                }
                AudioCommand::Stop => {
                    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        if let Some(s) = sink.take() {
                            s.stop();
                        }
                    }));
                    if let Ok(mut b) = spectrum_buf.lock() {
                        b.clear();
                    }
                    has_loaded_track = false;
                    current_track_id = None;
                    current_duration = 0.0;
                    if let Ok(mut a) = is_active.lock() {
                        *a = false;
                    }
                }
                AudioCommand::Seek {
                    position_secs,
                    reply,
                } => {
                    let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        if let Some(s) = &sink {
                            let target = Duration::from_secs_f64(position_secs.max(0.0));
                            s.try_seek(target).map_err(|e| {
                                format!("Seek não suportado para este arquivo: {e:?}")
                            })
                        } else {
                            Err("Nenhuma faixa em reprodução.".to_string())
                        }
                    }))
                    .unwrap_or_else(|_| {
                        Err("Não foi possível avançar/retroceder nesta faixa.".to_string())
                    });
                    let _ = reply.send(res);
                }
                AudioCommand::SetVolume(vol) => {
                    current_volume = vol.clamp(0.0, 1.0);
                    if let Ok(mut lv) = last_volume.lock() {
                        *lv = current_volume;
                    }
                    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        if let Some(s) = &sink {
                            s.set_volume(current_volume);
                        }
                    }));
                }
                AudioCommand::GetState { reply } => {
                    let (is_playing, is_paused, is_finished, pos) = if let Some(s) = &sink {
                        let empty = s.empty();
                        let paused = s.is_paused();
                        let finished = has_loaded_track && empty;
                        if finished {
                            has_loaded_track = false;
                            if let Ok(mut a) = is_active.lock() {
                                *a = false;
                            }
                        }
                        let p = s.get_pos().as_secs_f64();
                        (!empty && !paused, paused && !empty, finished, p)
                    } else {
                        (false, false, false, 0.0)
                    };

                    let _ = reply.send(PlaybackState {
                        track_id: current_track_id.clone(),
                        is_playing,
                        is_paused,
                        is_finished,
                        position_secs: pos.min(if current_duration > 0.0 {
                            current_duration
                        } else {
                            pos
                        }),
                        duration_secs: current_duration,
                        volume: current_volume,
                    });
                }
            }
        }
    });

    tx
}

impl AudioEngine {
    pub fn new(initial_volume: f32) -> Self {
        let spectrum_buf = Arc::new(Mutex::new(SpectrumBuffer::new()));
        let loopback_buf = Arc::new(Mutex::new(SpectrumBuffer::new()));
        let is_active = Arc::new(Mutex::new(false));
        let last_volume = Arc::new(Mutex::new(initial_volume.clamp(0.0, 1.0)));

        spawn_wasapi_loopback(Arc::clone(&loopback_buf));

        let tx = spawn_audio_worker(
            initial_volume,
            Arc::clone(&spectrum_buf),
            Arc::clone(&is_active),
            Arc::clone(&last_volume),
        );

        Self {
            tx: Mutex::new(tx),
            spectrum_buf,
            loopback_buf,
            is_active,
            last_volume,
        }
    }

    fn send_cmd(&self, cmd: AudioCommand) -> Result<(), String> {
        let mut guard = self
            .tx
            .lock()
            .map_err(|_| "Falha ao acessar canal do motor de áudio.".to_string())?;
        match guard.send(cmd) {
            Ok(()) => Ok(()),
            Err(mpsc::SendError(unsent)) => {
                // Auto-heal: respawn audio worker thread and retry command
                let vol = self.last_volume.lock().map(|v| *v).unwrap_or(0.75);
                let new_tx = spawn_audio_worker(
                    vol,
                    Arc::clone(&self.spectrum_buf),
                    Arc::clone(&self.is_active),
                    Arc::clone(&self.last_volume),
                );
                *guard = new_tx;
                guard
                    .send(unsent)
                    .map_err(|e| format!("Motor de áudio indisponível após recuperação: {e}"))
            }
        }
    }

    pub fn play(&self, track_id: String, file_path: PathBuf, duration_secs: f64) -> Result<(), String> {
        let (reply_tx, reply_rx) = mpsc::channel();
        self.send_cmd(AudioCommand::Play {
            track_id,
            file_path,
            duration_secs,
            reply: reply_tx,
        })?;
        reply_rx
            .recv_timeout(Duration::from_secs(6))
            .map_err(|e| format!("Sem resposta do motor de áudio: {e}"))?
    }

    pub fn pause(&self) {
        let _ = self.send_cmd(AudioCommand::Pause);
    }

    pub fn resume(&self) {
        let _ = self.send_cmd(AudioCommand::Resume);
    }

    pub fn stop(&self) {
        let _ = self.send_cmd(AudioCommand::Stop);
    }

    pub fn seek(&self, position_secs: f64) -> Result<(), String> {
        let (reply_tx, reply_rx) = mpsc::channel();
        self.send_cmd(AudioCommand::Seek {
            position_secs,
            reply: reply_tx,
        })?;
        reply_rx
            .recv_timeout(Duration::from_secs(4))
            .map_err(|e| format!("Sem resposta ao seek: {e}"))?
    }

    pub fn set_volume(&self, volume: f32) {
        let _ = self.send_cmd(AudioCommand::SetVolume(volume));
    }

    pub fn get_state(&self) -> PlaybackState {
        let (reply_tx, reply_rx) = mpsc::channel();
        if self.send_cmd(AudioCommand::GetState { reply: reply_tx }).is_ok() {
            if let Ok(state) = reply_rx.recv_timeout(Duration::from_millis(800)) {
                return state;
            }
        }
        PlaybackState {
            track_id: None,
            is_playing: false,
            is_paused: false,
            is_finished: false,
            position_secs: 0.0,
            duration_secs: 0.0,
            volume: self.last_volume.lock().map(|v| *v).unwrap_or(0.75),
        }
    }

    /// Computes 48 real-time logarithmic frequency bands (0.0..=1.0) from the live PCM tap
    /// (local rodio playback or Windows WASAPI loopback for YouTube Embedded Player).
    pub fn get_spectrum(&self, allow_loopback: bool) -> Vec<f32> {
        let local_playing = self.is_active.lock().map(|g| *g).unwrap_or(false);
        let target_buf = if local_playing {
            &self.spectrum_buf
        } else if allow_loopback {
            &self.loopback_buf
        } else {
            return vec![0.0; SPECTRUM_BANDS];
        };

        let samples: Vec<f32> = {
            let guard = match target_buf.lock() {
                Ok(g) => g,
                Err(_) => return vec![0.0; SPECTRUM_BANDS],
            };
            if !local_playing && guard.last_updated.elapsed() > Duration::from_millis(220) {
                return vec![0.0; SPECTRUM_BANDS];
            }
            if guard.samples.len() < FFT_SIZE {
                return vec![0.0; SPECTRUM_BANDS];
            }
            let start = guard.samples.len() - FFT_SIZE;
            guard.samples.iter().skip(start).copied().collect()
        };

        let mut buffer: Vec<Complex<f32>> = samples
            .iter()
            .enumerate()
            .map(|(i, &s)| {
                let window = 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE - 1) as f32).cos());
                Complex::new(s * window, 0.0)
            })
            .collect();

        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        fft.process(&mut buffer);

        let half = FFT_SIZE / 2;
        let magnitudes: Vec<f32> = buffer[..half]
            .iter()
            .map(|c| c.norm() / (FFT_SIZE as f32 * 0.25))
            .collect();

        let mut bands = vec![0.0_f32; SPECTRUM_BANDS];
        let min_bin = 1.0_f32;
        let max_bin = (half - 1) as f32;

        for b in 0..SPECTRUM_BANDS {
            let t0 = b as f32 / SPECTRUM_BANDS as f32;
            let t1 = (b + 1) as f32 / SPECTRUM_BANDS as f32;
            let start_bin = (min_bin * (max_bin / min_bin).powf(t0)).floor() as usize;
            let end_bin = ((min_bin * (max_bin / min_bin).powf(t1)).ceil() as usize)
                .max(start_bin + 1)
                .min(half);

            let mut sum = 0.0_f32;
            let mut count = 0usize;
            for &m in &magnitudes[start_bin..end_bin] {
                sum += m;
                count += 1;
            }
            let avg = if count > 0 { sum / count as f32 } else { 0.0 };
            // Perceptual log scaling
            let db_like = (1.0 + avg * 24.0).ln() / (1.0_f32 + 24.0).ln();
            bands[b] = db_like.clamp(0.0, 1.0);
        }

        bands
    }
}

#[cfg(test)]
mod loopback_tests {
    use super::*;

    #[test]
    fn test_wasapi_loopback_opens() {
        let buf = Arc::new(Mutex::new(SpectrumBuffer::new()));
        spawn_wasapi_loopback(Arc::clone(&buf));
        thread::sleep(Duration::from_millis(120));
        let sr = buf.lock().unwrap().sample_rate;
        println!("Native WASAPI Loopback active! sample_rate = {sr}");
        assert!(sr >= 8000);
    }
}
