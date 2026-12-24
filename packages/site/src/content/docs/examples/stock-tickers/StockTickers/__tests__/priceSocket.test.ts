/// <reference types="bun" />

import { expect, mock, test } from "bun:test";
import { install } from "@sinonjs/fake-timers";
import { createPriceSocketLoopback } from "../priceSocket";

const priceUrl = "wss://example.com/api/stock-prices";

test("only intercepts the exact price URL and restores WebSocket when startup throws", () => {
  const original = globalThis.WebSocket;
  const construct = mock(() => {
    throw new Error("native constructor");
  });
  const nativeSocket = new Proxy(original, { construct });
  const withPriceSocket = createPriceSocketLoopback();
  const clock = install();
  globalThis.WebSocket = nativeSocket;
  try {
    expect(() =>
      withPriceSocket(priceUrl, () => {
        expect(
          () => new WebSocket("wss://elsewhere.test/api/stock-prices"),
        ).toThrow("native constructor");
        expect(
          () => new WebSocket("wss://example.com/other/stock-prices"),
        ).toThrow("native constructor");
        const socket = new WebSocket(priceUrl);
        const open = mock();
        socket.addEventListener("open", open);
        socket.close();
        clock.tick(1);
        expect(open).not.toHaveBeenCalled();
        throw new Error("startup failed");
      }),
    ).toThrow("startup failed");
    expect(construct).toHaveBeenCalledTimes(2);
    expect(globalThis.WebSocket).toBe(nativeSocket);
  } finally {
    globalThis.WebSocket = original;
    clock.uninstall();
  }
});

test("closing from a price event cancels all remaining price ticks", () => {
  const clock = install();
  const withPriceSocket = createPriceSocketLoopback();
  const receive = mock();
  try {
    withPriceSocket(priceUrl, () => {
      const socket = new WebSocket(priceUrl);
      socket.addEventListener("open", () => socket.send("subscribe:AAAA,BBBB"));
      socket.addEventListener("message", (event) => {
        receive(event.data);
        socket.close();
      });
    });
    clock.tick(2_000);
    expect(receive).toHaveBeenCalledTimes(1);
    expect(receive).toHaveBeenCalledWith(
      expect.stringMatching(/^AAAA:-?\d+\.\d{2}$/),
    );
    expect(clock.countTimers()).toBe(0);
  } finally {
    clock.uninstall();
  }
});
