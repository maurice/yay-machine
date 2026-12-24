import { defineMachine, type StateTransitionsConfig } from "yay-machine";
import type { HardwareInterface } from "./HardwareInterface";

/*
 * Tape machine: think old school physical VCR or similar
 */

export interface TapeState {
  readonly name: "stopped" | "playing" | "paused" | "scrubbing";
  readonly speed: number;
  readonly position: number; // seconds relative to where the tape was loaded
  readonly aspectRatio: string;
  readonly hardware: HardwareInterface;
}

export type TapeEvent =
  | {
      readonly type: "PLAY" | "PAUSE" | "STOP";
    }
  | {
      readonly type: "SCRUB";
      readonly direction: "forward" | "backward";
    }
  | {
      readonly type: "MOVE";
      readonly seconds: number;
    }
  | {
      readonly type: "SET_ASPECT_RATIO";
      readonly aspectRatio: string; // "12x9" etc
    };

const maxScrubSpeed = 4;

const moving = (
  to: "playing" | "scrubbing",
): StateTransitionsConfig<TapeState, TapeEvent, TapeState, false> => ({
  PAUSE: {
    to: "paused",
    data: ({ state }) => ({ ...state, speed: 0 }),
  },
  MOVE: {
    to,
    data: ({ state, event }) => ({
      ...state,
      position: state.position + event.seconds,
    }),
  },
});

export const tapeMachine = defineMachine<TapeState, TapeEvent>({
  initialState: {
    name: "stopped",
    speed: 0,
    position: 0,
    aspectRatio: "12x9",
    hardware: undefined!,
  },
  onStart: ({ state, send }) => {
    const cleanupFns = [
      state.hardware.onMove((seconds) => send({ type: "MOVE", seconds })),
      state.hardware.on("end", () => send({ type: "STOP" })),
      state.hardware.on("start", () => send({ type: "STOP" })),
    ];
    return () => cleanupFns.forEach((fn) => fn());
  },
  states: {
    stopped: {
      onEnter: ({ state: { hardware } }) => {
        hardware.stopMotor();
        hardware.disengageHead();
      },
    },
    paused: {
      onEnter: ({ state: { hardware } }) => {
        hardware.stopMotor();
      },
    },
    playing: {
      onEnter: ({ state: { hardware, speed }, event }) => {
        if (event?.type !== "MOVE") {
          hardware.engageHead();
          hardware.startMotor("forward", speed);
        }
      },
      on: moving("playing"),
    },
    scrubbing: {
      onEnter: ({ state: { hardware, speed }, event }) => {
        if (event?.type !== "MOVE") {
          hardware.startMotor(
            speed > 1 ? "forward" : "backward",
            Math.abs(speed),
          );
        }
      },
      on: {
        ...moving("scrubbing"),
        SCRUB: [
          {
            to: "scrubbing",
            data: ({ state, event }) => ({
              ...state,
              speed: event.direction === "forward" ? 2 : -2,
            }),
            when: ({ state, event }) =>
              Math.abs(state.speed) === maxScrubSpeed ||
              state.speed > 0 !== (event.direction === "forward"),
          },
          {
            to: "scrubbing",
            data: ({ state }) => ({
              ...state,
              speed: state.speed > 1 ? state.speed + 1 : state.speed - 1,
            }),
          },
        ],
      },
    },
  },
  on: {
    PLAY: {
      to: "playing",
      data: ({ state }) => ({ ...state, speed: 1 }),
      when: ({ state }) => state.name !== "playing" && !state.hardware.atEnd(),
    },
    STOP: {
      to: "stopped",
      data: ({ state }) => ({ ...state, speed: 0 }),
    },
    SCRUB: [
      {
        to: "scrubbing",
        when: ({ state: { hardware }, event }) =>
          event.direction === "forward" && !hardware.atEnd(),
        data: ({ state }) => ({ ...state, speed: 2 }),
      },
      {
        to: "scrubbing",
        when: ({ state: { hardware }, event }) =>
          event.direction === "backward" && !hardware.atStart(),
        data: ({ state }) => ({ ...state, speed: -2 }),
      },
    ],
    SET_ASPECT_RATIO: {
      data: ({ state, event }) => ({
        ...state,
        aspectRatio: event.aspectRatio,
      }),
    },
  },
});
