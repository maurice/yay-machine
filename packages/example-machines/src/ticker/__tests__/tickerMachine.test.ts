import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { tickerMachine } from "../tickerMachine";

const URL = "wss://yay-machine.js.org/prices";

class FakeWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;

  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  readonly send = mock((_message: string) => {});
  readonly close = mock(() => {
    this.readyState = FakeWebSocket.CLOSED;
  });

  constructor(url: string) {
    super();
    this.url = url;
    sockets.push(this);
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }

  receive(data: string) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }

  drop() {
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatchEvent(new Event("close"));
  }
}

const asWebSocket = (socket: FakeWebSocket) => socket as unknown as WebSocket;

let sockets: FakeWebSocket[];
const NativeWebSocket = globalThis.WebSocket;

beforeEach(() => {
  sockets = [];
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
});

afterEach(() => {
  globalThis.WebSocket = NativeWebSocket;
});

const connect = () => {
  const ticker = tickerMachine
    .newInstance({ initialState: { name: "disconnected", url: URL } })
    .start();
  ticker.send({ type: "CONNECT" });
  const [socket] = sockets;
  socket.open();
  return { ticker, socket };
};

const connectedState = (ticker: ReturnType<typeof connect>["ticker"]) => {
  const { state } = ticker;
  if (state.name !== "connected") {
    throw new Error(`Expected connected, got ${state.name}`);
  }
  return state;
};

test("ticker machine connects only when asked", () => {
  const ticker = tickerMachine
    .newInstance({ initialState: { name: "disconnected", url: URL } })
    .start();
  expect(ticker.state).toEqual({ name: "disconnected", url: URL });
  expect(sockets).toEqual([]);

  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1" });
  expect(ticker.state).toEqual({ name: "disconnected", url: URL });

  ticker.send({ type: "CONNECT" });
  expect(ticker.state).toEqual({ name: "connecting", url: URL });
  expect(sockets.map((it) => it.url)).toEqual([URL]);

  sockets[0].open();
  expect(ticker.state).toEqual({
    name: "connected",
    url: URL,
    socket: asWebSocket(sockets[0]),
    symbols: {},
    subscriptions: {},
  });
  expect(sockets[0].close).not.toHaveBeenCalled();
});

test("ticker machine manages multiple price machines for single subscribers", () => {
  const { ticker, socket } = connect();

  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1" });
  expect(ticker.state).toEqual({
    name: "connected",
    url: URL,
    symbols: {
      AAAA: expect.anything(),
    },
    subscriptions: { "sub-1": "AAAA" },
    socket: asWebSocket(socket),
  });
  expect(connectedState(ticker).symbols["AAAA"].state).toEqual({
    name: "pending",
  });
  expect(socket.send.mock.calls).toEqual([["subscribe:AAAA"]]);

  // add a few more
  ticker.send({ type: "ADD_TICKER", symbol: "BBBB", subscriptionId: "sub-2" });
  ticker.send({ type: "ADD_TICKER", symbol: "CCCC", subscriptionId: "sub-3" });
  ticker.send({ type: "ADD_TICKER", symbol: "DDDD", subscriptionId: "sub-4" });
  expect(socket.send.mock.calls.slice(1)).toEqual([
    ["subscribe:BBBB"],
    ["subscribe:CCCC"],
    ["subscribe:DDDD"],
  ]);

  socket.receive("BBBB:23.4,CCCC:234.1,BBBB:19.7,DDDD:256.1");
  const { symbols } = connectedState(ticker);
  expect(symbols["AAAA"].state).toEqual({ name: "pending" });
  expect(symbols["BBBB"].state).toEqual({
    name: "live",
    price: 19.7,
    change: "down",
    timeValid: 5000,
    priceTime: expect.any(Number),
  });
  expect(symbols["CCCC"].state).toEqual({
    name: "live",
    price: 234.1,
    change: "none",
    timeValid: 5000,
    priceTime: expect.any(Number),
  });
  expect(symbols["DDDD"].state).toEqual({
    name: "live",
    price: 256.1,
    change: "none",
    timeValid: 5000,
    priceTime: expect.any(Number),
  });

  const cccc = symbols["CCCC"];
  ticker.send({ type: "REMOVE_TICKER", subscriptionId: "sub-3" });
  expect(socket.send.mock.calls.slice(4)).toEqual([["unsubscribe:CCCC"]]);
  expect(connectedState(ticker).symbols).not.toHaveProperty("CCCC");
  expect(() =>
    cccc.send({ type: "TICK", price: 1, timeValid: 5_000 }),
  ).toThrow(); // cccc should be stopped

  expect(ticker.state).toEqual({
    name: "connected",
    url: URL,
    symbols: {
      AAAA: expect.anything(),
      BBBB: expect.anything(),
      DDDD: expect.anything(),
    },
    subscriptions: { "sub-1": "AAAA", "sub-2": "BBBB", "sub-4": "DDDD" },
    socket: asWebSocket(socket),
  });
});

test("ticker machine manages price machines for multiple subscribers", () => {
  const { ticker, socket } = connect();

  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1a" });
  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1b" });
  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1c" });
  expect(ticker.state).toEqual({
    name: "connected",
    url: URL,
    symbols: {
      AAAA: expect.anything(),
    },
    subscriptions: { "sub-1a": "AAAA", "sub-1b": "AAAA", "sub-1c": "AAAA" },
    socket: asWebSocket(socket),
  });
  expect(socket.send.mock.calls).toEqual([["subscribe:AAAA"]]);

  ticker.send({ type: "REMOVE_TICKER", subscriptionId: "sub-1b" });
  ticker.send({ type: "REMOVE_TICKER", subscriptionId: "sub-1a" });
  expect(ticker.state).toEqual({
    name: "connected",
    url: URL,
    symbols: {
      AAAA: expect.anything(),
    },
    subscriptions: { "sub-1c": "AAAA" },
    socket: asWebSocket(socket),
  });
  expect(socket.send).toHaveBeenCalledTimes(1); // still

  ticker.send({ type: "REMOVE_TICKER", subscriptionId: "sub-1c" });
  expect(ticker.state).toEqual({
    name: "connected",
    url: URL,
    symbols: {},
    subscriptions: {},
    socket: asWebSocket(socket),
  });
  expect(socket.send.mock.calls.slice(1)).toEqual([["unsubscribe:AAAA"]]);
});

test("ticker machine disconnects with active subscriptions", () => {
  const { ticker, socket } = connect();
  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1" });
  const aaaa = connectedState(ticker).symbols["AAAA"];

  ticker.send({ type: "DISCONNECT" });
  expect(ticker.state).toEqual({ name: "disconnected", url: URL });
  expect(socket.close).toHaveBeenCalledTimes(1);
  expect(() =>
    aaaa.send({ type: "TICK", price: 1, timeValid: 5_000 }),
  ).toThrow(); // aaaa should be stopped

  // the old socket can no longer affect the machine
  socket.receive("AAAA:1");
  socket.drop();
  expect(ticker.state).toEqual({ name: "disconnected", url: URL });

  // and we can connect again
  ticker.send({ type: "CONNECT" });
  sockets[1].open();
  expect(ticker.state).toEqual({
    name: "connected",
    url: URL,
    socket: asWebSocket(sockets[1]),
    symbols: {},
    subscriptions: {},
  });
});

test("ticker machine can cancel a connection before it opens", () => {
  const ticker = tickerMachine
    .newInstance({ initialState: { name: "disconnected", url: URL } })
    .start();
  ticker.send({ type: "CONNECT" });

  ticker.send({ type: "DISCONNECT" });
  expect(ticker.state).toEqual({ name: "disconnected", url: URL });
  expect(sockets[0].close).toHaveBeenCalledTimes(1);

  sockets[0].open();
  expect(ticker.state).toEqual({ name: "disconnected", url: URL });
});

test("ticker machine reports connection failures", () => {
  const ticker = tickerMachine
    .newInstance({ initialState: { name: "disconnected", url: URL } })
    .start();
  ticker.send({ type: "CONNECT" });
  sockets[0].drop();
  expect(ticker.state).toEqual({
    name: "disconnected",
    url: URL,
    errorMessage: "Unable to connect",
  });

  ticker.send({ type: "CONNECT" });
  sockets[1].open();
  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1" });
  const aaaa = connectedState(ticker).symbols["AAAA"];
  sockets[1].drop();
  expect(ticker.state).toEqual({
    name: "disconnected",
    url: URL,
    errorMessage: "Connection lost",
  });
  expect(() =>
    aaaa.send({ type: "TICK", price: 1, timeValid: 5_000 }),
  ).toThrow(); // aaaa should be stopped
});

test("stopping the ticker machine closes its connection", () => {
  const { ticker, socket } = connect();
  ticker.send({ type: "ADD_TICKER", symbol: "AAAA", subscriptionId: "sub-1" });
  const aaaa = connectedState(ticker).symbols["AAAA"];

  ticker.stop();
  expect(socket.close).toHaveBeenCalledTimes(1);
  expect(() =>
    aaaa.send({ type: "TICK", price: 1, timeValid: 5_000 }),
  ).toThrow(); // aaaa should be stopped
});

test("documented usage subscribes once connected", async () => {
  const log = spyOn(console, "log").mockImplementation(() => {});
  try {
    await import("../tickerMachineUsage");
    const [socket] = sockets;
    socket.open();
    expect(socket.send.mock.calls).toEqual([["subscribe:YAAY"]]);

    socket.receive("YAAY:12.5");
    expect(log).toHaveBeenCalledWith(
      "YAAY price went %s and is now %s",
      "none",
      12.5,
    );
  } finally {
    log.mockRestore();
  }
});
