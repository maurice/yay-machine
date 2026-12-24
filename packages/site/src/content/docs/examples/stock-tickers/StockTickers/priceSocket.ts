import { createPriceFeed } from "./priceFeed";

class PriceSocket extends EventTarget {
  readonly #feed: ReturnType<typeof createPriceFeed>;
  readonly #openTimer: ReturnType<typeof setTimeout>;
  #state: number = WebSocket.CONNECTING;

  constructor(prices: Record<string, number>) {
    super();
    this.#feed = createPriceFeed((data) => {
      this.dispatchEvent(new MessageEvent<string>("message", { data }));
    }, prices);
    this.#openTimer = setTimeout(() => {
      this.#state = WebSocket.OPEN;
      this.dispatchEvent(new Event("open"));
    }, 0);
  }

  get readyState() {
    return this.#state;
  }

  send(message: string) {
    if (this.#state === WebSocket.CONNECTING) {
      throw new DOMException(
        "WebSocket is still connecting",
        "InvalidStateError",
      );
    }
    if (this.#state !== WebSocket.OPEN) {
      return;
    }
    if (message.startsWith("subscribe:")) {
      for (const symbol of message.slice("subscribe:".length).split(",")) {
        this.#feed.subscribe(symbol);
      }
    } else if (message.startsWith("unsubscribe:")) {
      for (const symbol of message.slice("unsubscribe:".length).split(",")) {
        this.#feed.unsubscribe(symbol);
      }
    }
  }

  close() {
    this.#state = WebSocket.CLOSED;
    clearTimeout(this.#openTimer);
    this.#feed.dispose();
  }
}

export const createPriceSocketLoopback = () => {
  const prices: Record<string, number> = {};

  return (url: string, start: () => void) => {
    const NativeWebSocket = globalThis.WebSocket;
    globalThis.WebSocket = new Proxy(NativeWebSocket, {
      construct(target, args, newTarget) {
        return args[0] === url
          ? new PriceSocket(prices)
          : Reflect.construct(target, args, newTarget);
      },
    });
    try {
      start();
    } finally {
      globalThis.WebSocket = NativeWebSocket;
    }
  };
};
