import { expect, mock, test } from "bun:test";
import type { HardwareInterface } from "../HardwareInterface";
import { tapeMachine } from "../tapeMachine";
import "../tapeMachineUsage"; // sanity check the documented example

const mockHardware = () => {
  let position = 0;

  const hardware = {
    engageHead: mock(),
    disengageHead: mock(),
    startMotor: mock(),
    stopMotor: mock(),
    atStart: () => position === 0,
    atEnd: () => position === 1,
    onMove: mock((_callback: (seconds: number) => void) => mock()),
    on: mock((..._params: Parameters<HardwareInterface["on"]>) => mock()),
  } satisfies HardwareInterface;

  const setPosition = (newPosition: number) => {
    position = newPosition;
  };

  const fireEvent = (name: Parameters<HardwareInterface["on"]>[0]) => {
    const call = hardware.on.mock.calls.find((it) => it[0] === name)!;
    call[1]();
  };

  return { hardware, setPosition, fireEvent };
};

const setup = () => {
  const { hardware, setPosition, fireEvent } = mockHardware();
  const tape = tapeMachine
    .newInstance({
      initialState: {
        name: "stopped",
        speed: 0,
        position: 0,
        aspectRatio: "12x9",
        hardware,
      },
    })
    .start();
  return { tape, hardware, setPosition, fireEvent };
};

test("play, pause, play, stop", () => {
  const { tape, hardware } = setup();
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "PLAY" });
  expect(tape.state).toMatchObject({ name: "playing", speed: 1 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);

  tape.send({ type: "PAUSE" });
  expect(tape.state).toMatchObject({ name: "paused", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(2);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(1); // still

  tape.send({ type: "PLAY" });
  expect(tape.state).toMatchObject({ name: "playing", speed: 1 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(2); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(2);
  expect(hardware.startMotor).toHaveBeenCalledTimes(2);

  tape.send({ type: "STOP" });
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(3);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(2);
  expect(hardware.engageHead).toHaveBeenCalledTimes(2); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(2); // still
});

test("hardware movement updates the counter without restarting the motor", () => {
  const { tape, hardware, setPosition } = setup();
  setPosition(0.5);
  const [move] = hardware.onMove.mock.calls[0];
  tape.send({ type: "SCRUB", direction: "backward" });
  move(-3);
  expect(tape.state.position).toBe(-3);
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  tape.send({ type: "PAUSE" });
  expect(tape.state).toMatchObject({ name: "paused", speed: 0, position: -3 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(2);
  move(-1);
  expect(tape.state.position).toBe(-3);
  tape.send({ type: "PLAY" });
  move(1);
  expect(tape.state).toMatchObject({ speed: 1, position: -2 });
  expect(hardware.startMotor).toHaveBeenCalledTimes(2);
  expect(hardware.engageHead).toHaveBeenCalledTimes(1);
  tape.send({ type: "STOP" });
  expect(tape.state.position).toBe(-2);
});

test("winding cycles through 2x, 3x and 4x in either direction", () => {
  const { tape, hardware, setPosition } = setup();
  setPosition(0.5);
  for (const direction of ["forward", "backward"] as const) {
    const sign = direction === "forward" ? 1 : -1;
    for (const speed of [2, 3, 4, 2, 3]) {
      tape.send({ type: "SCRUB", direction });
      expect(tape.state.speed).toBe(sign * speed);
      expect(hardware.startMotor).toHaveBeenLastCalledWith(direction, speed);
    }
  }
});

test("play, scrub, play", () => {
  const { tape, hardware } = setup();
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "PLAY" });
  expect(tape.state).toMatchObject({ name: "playing", speed: 1 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 1);

  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 2 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(2);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 2);

  tape.send({ type: "PLAY" });
  expect(tape.state).toMatchObject({ name: "playing", speed: 1 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(2);
  expect(hardware.startMotor).toHaveBeenCalledTimes(3);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 1);
});

test("play to end", () => {
  const { tape, hardware, fireEvent } = setup();
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "PLAY" });
  expect(tape.state).toMatchObject({ name: "playing", speed: 1 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledWith("forward", 1);

  fireEvent("end");
  expect(tape.state.name).toBe("stopped");
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(2);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(2);
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(1); // still
});

test("scrub while stopped", () => {
  const { tape, hardware } = setup();
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 2 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 2);

  // faster
  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 3 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(2);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 3);

  // faster
  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 4 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(3);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 4);
});

test("scrub while playing", () => {
  const { tape, hardware } = setup();
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "PLAY" });
  expect(tape.state).toMatchObject({ name: "playing", speed: 1 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledWith("forward", 1);

  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 2 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(2);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 2);

  // faster
  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 3 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(3);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 3);

  // faster
  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 4 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(4);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 4);
});

test("reverse scrubbing direction", () => {
  const { tape, hardware } = setup();
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 2 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 2);

  // faster
  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 3 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(2);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 3);

  // reverse
  tape.send({ type: "SCRUB", direction: "backward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: -2 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(3);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("backward", 2);

  // faster
  tape.send({ type: "SCRUB", direction: "backward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: -3 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(4);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("backward", 3);
});

test("scrub to end while playing", () => {
  const { tape, hardware, fireEvent } = setup();
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "PLAY" });
  expect(tape.state).toMatchObject({ name: "playing", speed: 1 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenCalledWith("forward", 1);

  tape.send({ type: "SCRUB", direction: "forward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: 2 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(2);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("forward", 2);

  fireEvent("end");
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(2);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(2);
  expect(hardware.engageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(2); // still
});

test("scrub to end while playing", () => {
  const { tape, hardware, fireEvent, setPosition } = setup();
  setPosition(1);
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1);
  expect(hardware.engageHead).not.toHaveBeenCalled();
  expect(hardware.startMotor).not.toHaveBeenCalled();

  tape.send({ type: "SCRUB", direction: "backward" });
  expect(tape.state).toMatchObject({ name: "scrubbing", speed: -2 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(1); // still
  expect(hardware.disengageHead).toHaveBeenCalledTimes(1); // still
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(1);
  expect(hardware.startMotor).toHaveBeenLastCalledWith("backward", 2);

  fireEvent("start");
  expect(tape.state).toMatchObject({ name: "stopped", speed: 0 });
  expect(hardware.stopMotor).toHaveBeenCalledTimes(2);
  expect(hardware.disengageHead).toHaveBeenCalledTimes(2);
  expect(hardware.engageHead).not.toHaveBeenCalled(); // still
  expect(hardware.startMotor).toHaveBeenCalledTimes(1); // still
});
