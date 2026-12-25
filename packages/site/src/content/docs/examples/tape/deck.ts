import {
  type HardwareInterface,
  tapeMachine,
} from "@yay-machine/example-machines";

export const framesPerSecond = 10;
export const frameCount = 120;

export const createDeck = (initialFrame = 0) => {
  const events = new EventTarget();
  const listeners = new Set<(seconds: number) => void>();
  let frame = initialFrame;
  let speed = 0;
  let headEngaged = false;

  const hardware: HardwareInterface = {
    engageHead() {
      headEngaged = true;
    },
    disengageHead() {
      headEngaged = false;
    },
    startMotor(direction, rate) {
      speed = direction === "forward" ? rate : -rate;
    },
    stopMotor() {
      speed = 0;
    },
    atStart() {
      return frame === 0;
    },
    atEnd() {
      return frame === frameCount;
    },
    onMove(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    on(name, callback) {
      events.addEventListener(name, callback);
      return () => events.removeEventListener(name, callback);
    },
  };

  const machine = tapeMachine.newInstance({
    initialState: {
      name: "stopped",
      speed: 0,
      position: 0,
      aspectRatio: "12x9",
      hardware,
    },
  });

  const seconds = () => Math.trunc((frame - initialFrame) / framesPerSecond);

  return {
    machine,
    get frame() {
      return frame;
    },
    get headEngaged() {
      return headEngaged;
    },
    advance(ticks = 1) {
      if (!speed) {
        return frame;
      }
      const previous = seconds();
      frame = Math.max(0, Math.min(frameCount, frame + speed * ticks));
      const delta = seconds() - previous;
      if (delta !== 0) {
        for (const listener of listeners) {
          listener(delta);
        }
      }
      if (hardware.atStart() || hardware.atEnd()) {
        events.dispatchEvent(new Event(hardware.atStart() ? "start" : "end"));
      }
      return frame;
    },
  };
};
