import {
  type TickersEvent,
  type TickersState,
  tickerMachine,
} from "@yay-machine/example-machines";
import { useEffect, useState } from "react";
import type { MachineInstanceOf } from "yay-machine";
import { useConnected } from "./connected";
import type { createPriceSocketLoopback } from "./priceSocket";

type TickerMachine = MachineInstanceOf<typeof tickerMachine>;
type PriceSocketLoopback = ReturnType<typeof createPriceSocketLoopback>;

export interface Tickers {
  readonly machine?: TickerMachine | undefined;
  readonly state?: TickersState | undefined;
  readonly event?: TickersEvent | undefined;
  readonly send?: TickerMachine["send"] | undefined;
  readonly feedError?: string | undefined;
}

const getInitialState = (): TickersState => ({
  name: "connecting",
  url: `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/stock-prices`,
  symbols: {},
  subscriptions: {},
});

export const useTickers = (): Tickers => {
  const [connected] = useConnected();
  const [withPriceSocket, setWithPriceSocket] = useState<PriceSocketLoopback>();
  const [feedError, setFeedError] = useState<string>();
  const [tickers, setTickers] = useState<Tickers | undefined>();

  useEffect(() => {
    const initialState = getInitialState();
    const tickers = tickerMachine.newInstance({ initialState });
    const started = connected && withPriceSocket !== undefined;

    const unsubscribe = tickers.subscribe(({ state, event }) => {
      setTickers({
        machine: tickers,
        state,
        event,
        // oxlint-disable-next-line typescript/unbound-method -- machine methods are closures and never use `this`
        send: started ? tickers.send : undefined,
      });
    });

    if (started) {
      withPriceSocket(initialState.url, () => tickers.start());
    }

    return () => {
      unsubscribe();
      if (started) {
        tickers.stop();
        for (const price of Object.values(tickers.state.symbols)) {
          price.stop();
        }
      }
    };
  }, [connected, withPriceSocket]);

  useEffect(() => {
    let active = true;

    void import("./priceSocket").then(
      ({ createPriceSocketLoopback }) => {
        if (active) {
          setWithPriceSocket(() => createPriceSocketLoopback());
        }
      },
      (error: unknown) => {
        if (active) {
          setFeedError(error instanceof Error ? error.message : String(error));
        }
      },
    );

    return () => {
      active = false;
    };
  }, []);

  return feedError !== undefined ? { ...tickers, feedError } : (tickers ?? {});
};
