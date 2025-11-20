import { SetStateAction, useEffect, useRef, useState } from 'react';

const DEFAULT_FPS = 60; // assumes somewhat standard fps before first fps calculation
const FPS_UPDATE_INTERVAL = 1000; // time inbetwen fps calculations in ms
const THRESHHOLD = 0.01; // intensity threshold to round pixels down to 0
const MIN_FPS = 5; // use a min fps to avoid asymptotic behavior
const PIXEL_WIDTH = 4;  // channels per pixel (r, g, b, a)

export type Color = [number, number, number]; // (r, g, b)
// sampleCallback should be called for each sample from the audio during the specified duration
// audio should be stereo and be scaled to [-1, 1]
export type AudioSource =  (duration: number, sampleCallback: (channel1: number, channel2: number) => void) => void;

type SampleCallback = (channel1: number, channel2: number) => void;

interface VectorscopeProps {
  audioSource: AudioSource,
  size: number,
  decayTime: number,
  brightness: number,
  laserColor: Color,
  bgColor: Color,
  showFps: boolean,
  className: string,
  onClick: () => void,
};

export const Vectorscope: React.FC<VectorscopeProps> = (props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D>();
  const imageDataRef = useRef<ImageData>();
  const intensityRef = useRef<Map<number, number>>(new Map()); // map of pixel index to intensity [0, 1]
  const lastUpdateTimeRef = useRef<number>(0);
  const frameNumRef = useRef<number>(0); // number of frames since last FPS update

  const [fps, setFps] = useState<number>(DEFAULT_FPS);
  
  useEffect(() => {
    let frameRef: number;
    const decay = calcDecay(props.decayTime, fps);
    const drawPixel = defaultDrawPixelFn(intensityRef.current, props.size, props.brightness);
    const update = (time: number) => {
      updateFps(frameNumRef, lastUpdateTimeRef, time, setFps);
      // apply decay
      const intensity = intensityRef.current;
      for (let [key, value] of intensity) {
        intensity.set(key, value * (1 - decay));
      }
      // update intensity map with a frame worth of samples
      props.audioSource(1 / fps, drawPixel);
      // update canvas image data to current intensity map
      updateImage(intensity, props.laserColor, props.bgColor, ctxRef.current!, imageDataRef.current!);
      // request next frame
      frameRef = requestAnimationFrame(update);
    }
    frameRef = requestAnimationFrame(update);

    return () => {
      if (frameRef) {
        cancelAnimationFrame(frameRef);
      }
    }
  }, [props.decayTime, fps, props.audioSource, props.size, props.brightness, props.laserColor, props.bgColor]);


  useEffect(() => {
    if (canvasRef.current) {
      ctxRef.current = canvasRef.current.getContext('2d', {alpha: false}) || undefined;
    }
  }, [])

  useEffect(() => {
    const buffer = new ArrayBuffer(props.size * props.size * PIXEL_WIDTH);
    imageDataRef.current = new ImageData(new Uint8ClampedArray(buffer), props.size, props.size);
    const imageView = imageDataRef.current.data;
    // initialize background
    for (let i = 0; i < props.size ** 2; i++) {
      // even though alpha is disabled, alpha values must be initialized
      imageView[i * PIXEL_WIDTH + 3] = 255; // alpha in 4th position
      setColor(imageView, i, props.bgColor);
    }
    if (ctxRef.current) {
      ctxRef.current.putImageData(imageDataRef.current, 0, 0);
    }
  }, [props.bgColor, props.size]);

  return (
    <div className={props.className}>
      {props.showFps && <p className='absolute bg-black text-white rounded-md m-1'>{fps}</p>}
      <canvas  className='w-full' width={props.size} height={props.size} ref={canvasRef} onClick={props.onClick}/>
    </div>
  );
};

// calculate the decay constant to produce the desired decay time given current fps
const calcDecay = (decayTime: number, fps: number) => { 
  return 1 - Math.pow(THRESHHOLD, 1 / (decayTime * fps));
};

const updateFps = (frameNumRef: React.MutableRefObject<number>, lastUpdateTimeRef: React.MutableRefObject<number>, time: number, setFps: React.Dispatch<SetStateAction<number>>) => {
  frameNumRef.current++;
  const deltaTime = time - lastUpdateTimeRef.current;
  if (deltaTime > FPS_UPDATE_INTERVAL) {
    const newFps = Math.max(Math.round(frameNumRef.current / deltaTime * 1000), MIN_FPS);
    setFps(newFps);
    lastUpdateTimeRef.current = time;
    frameNumRef.current = 0;
  }
};

const updateImage = (intensity: Map<number, number>, fgColor: Color, bgColor: Color, ctx: CanvasRenderingContext2D, imageData: ImageData) => {
  const size = imageData.width; // width and height equal as image is square
  const imageView = imageData.data;
  // bounding rect of 'dirty' region
  let minX = 0, minY = 0, maxX = 0, maxY = 0;
  for (const [key, value] of intensity) {
    const x = key % size;
    const y = Math.floor(key / size);
    // update the bounding rect if the point is outside
    if (x < minX) {
      minX = x;
    } else if (x > maxX) {
      maxX = x;
    }
    if (y < minY) {
      minY = y;
    } else if (y > maxY) {
      maxY = y;
    }
    if (value < THRESHHOLD) {
      setColor(imageView, key, bgColor);
      intensity.delete(key);
    } else {
      const inverseValue = 1 - value;
      // linearly interpolate between foreground and background color
      const r = Math.round(value * fgColor[0] + inverseValue * bgColor[0]);
      const g = Math.round(value * fgColor[1] + inverseValue * bgColor[1]);
      const b = Math.round(value * fgColor[2] + inverseValue * bgColor[2]);
      setColor(imageView, key, [r, g, b]);
    }
  }
  if (imageData) {
    // update the canvas only in the 'dirty' region
    ctx.putImageData(imageData, 0, 0, minX, minY, maxX - minX + 1, maxY - minY + 1);
  }
};

const defaultDrawPixelFn = (intensityMap: Map<number, number>, size: number, brightness: number): SampleCallback => {
  return (amplitude1, amplitude2) => {
      // convert samples from scale [-1, 1] to [0, size)
      const x = Math.trunc((amplitude1 + 1) / 2 * (size - 1));
      const y = Math.trunc((amplitude2 + 1) / 2 * (size - 1));
      const idx = (y * size + x);
      if (intensityMap.has(idx)) {
        intensityMap.set(idx, Math.min(intensityMap.get(idx)! + brightness, 1));
      } else {
        intensityMap.set(idx, brightness);
      }
  };
};

const setColor = (dataView: Uint8ClampedArray, index: number, color: Color): void => {
  // sets r, g, b, assumes a=255
  const pixelIndex = index * PIXEL_WIDTH;
  dataView[pixelIndex] = color[0];
  dataView[pixelIndex + 1] = color[1];
  dataView[pixelIndex + 2] = color[2];
};
