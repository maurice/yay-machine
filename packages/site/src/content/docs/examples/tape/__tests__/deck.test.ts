import { expect, test } from "bun:test";
import { createDeck, frameCount, framesPerSecond } from "../deck";

test("a half-wound tape can cross counter zero in either direction", () => {
  const deck = createDeck(frameCount / 2);
  const tape = deck.machine.start();
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * framesPerSecond; i++) {
      deck.advance();
    }
  };

  expect(tape.state.position).toBe(0);
  tape.send({ type: "PLAY" });
  run(1);
  tape.send({ type: "SCRUB", direction: "backward" });
  run(2);
  expect(tape.state).toMatchObject({ name: "scrubbing", position: -3 });
  tape.send({ type: "PAUSE" });
  const pausedFrame = deck.frame;
  run(1);
  expect(deck.frame).toBe(pausedFrame);
  expect(deck.headEngaged).toBe(true);
  tape.send({ type: "PLAY" });
  run(4);
  expect(tape.state.position).toBe(1);
  tape.send({ type: "SCRUB", direction: "backward" });
  run(4);
  expect(tape.state).toMatchObject({ name: "stopped", position: -6 });
  expect(deck.headEngaged).toBe(false);
  tape.stop();
});
