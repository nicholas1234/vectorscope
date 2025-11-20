import { useEffect, useState } from 'react';
import "./App.css";
import { Vectorscope, Color, AudioSource} from "./Vectorscope";

const WAV_SAMPLES_BYTE_OFFSET = 44; // sample start location in WAV file
const WAV_SAMPLE_RATE_BYTE_OFFSET = 24; // sample rate location in WAV file
const INT16_MAX_VALUE = 2 ** 15; // max absolute value of signed int16

const DEFAULT_DECAY_TIME = 0.1;
const DEFAULT_BRIGHTNESS = 0.2;
const DEFAULT_BG_COLOR: Color = [20, 10, 30];
const DEFAULT_LASER_COLOR: Color = [0, 255, 0];
const DEFAULT_SIZE = 800;

const App: React.FC = () => {
  const [audio, setAudio] = useState<HTMLAudioElement>();
  const [audioSource, setAudioSource] = useState<AudioSource>(() => () => { });
  const [playing, setPlaying] = useState<boolean>(false);
  const [showFps, setShowFps] = useState<boolean>(true);

  const togglePlaying = () => {
    if (playing) {
      audio?.pause();
    } else {
      audio?.play();
    }
  };

  const loadWAVFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      let file = event.target.files[0];
      let reader = new FileReader();
      if (file) {
        reader.readAsArrayBuffer(file);
        reader.onload = (event: ProgressEvent<FileReader>) => {
          const result = event.target?.result;
          if (result instanceof ArrayBuffer) {
            const audio = new Audio(URL.createObjectURL(file));
            setAudioSource(WAVAudioSourceFn(result, audio));
            setAudio(audio);
          }
        }
      }
    }
  };

  useEffect(() => {
    if (audio) {
      audio.onpause = () => setPlaying(false);
      audio.onplay = () => setPlaying(true);
      audio.play();
    }
    return () => {
      audio?.pause();
    };
  }, [audio]);

  return (
    <div className='flex flex-col items-center justify-center h-dvh bg-spectra'>
      <Vectorscope className='w-1/3 p-1' audioSource={audioSource} showFps={showFps} size={DEFAULT_SIZE} decayTime={DEFAULT_DECAY_TIME} brightness={DEFAULT_BRIGHTNESS} laserColor={DEFAULT_LASER_COLOR} bgColor={DEFAULT_BG_COLOR} onClick={togglePlaying} />
      <input className='p-1' type='file' onChange={loadWAVFile} />
    </div>
  );
};

const WAVAudioSourceFn = (audioBuffer: ArrayBuffer, audio: HTMLAudioElement) => {
  return (): AudioSource => {
    const audioView = new Int16Array(audioBuffer, WAV_SAMPLES_BYTE_OFFSET);
    const sampleRate = new Uint32Array(audioBuffer, WAV_SAMPLE_RATE_BYTE_OFFSET, 1)[0]; // get 1 uint32 at specified location
    return (duration, sampleCallback) => {
      if (audioBuffer && audioView && !audio.paused) {
        const start = Math.round(audio.currentTime * sampleRate);
        const numSamples = Math.round(sampleRate * duration);
        for (let i = 0; i < numSamples; i++) {
          const curr = (i + start) * 2; // get interleaved index
          // scale to [-1, 1]
          sampleCallback(audioView[curr] / INT16_MAX_VALUE, audioView[curr + 1] / INT16_MAX_VALUE);
        }
      }  
    };
  } 
};

// TODO:
// add settings menu
// use browser AudiContext as audio source

export default App;
