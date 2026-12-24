import { defineMachine } from "yay-machine";
import { type PriceMachine, priceMachine } from "../price/priceMachine";

interface DisconnectedState {
  readonly name: "disconnected";
  readonly url: string;
  readonly errorMessage?: string;
}

interface ConnectingState {
  readonly name: "connecting";
  readonly url: string;
}

interface ConnectedState {
  readonly name: "connected";
  readonly url: string;
  readonly socket: WebSocket;
  readonly symbols: Record</* symbol */ string, PriceMachine>;
  readonly subscriptions: Record<
    /* subscriptionId */ string,
    /* symbol */ string
  >;
}

export type TickersState = DisconnectedState | ConnectingState | ConnectedState;

interface ConnectEvent {
  readonly type: "CONNECT";
}

interface ConnectedEvent {
  readonly type: "CONNECTED";
  readonly socket: WebSocket;
}

interface DisconnectEvent {
  readonly type: "DISCONNECT";
}

interface ConnectionClosedEvent {
  readonly type: "CONNECTION_CLOSED";
}

interface ReceivedDataEvent {
  readonly type: "RECEIVED_DATA";
  readonly data: string;
}

interface AddTickerEvent {
  readonly type: "ADD_TICKER";
  readonly symbol: string;
  readonly subscriptionId: string;
}

interface RemoveTickerEvent {
  readonly type: "REMOVE_TICKER";
  readonly subscriptionId: string;
}

export type TickersEvent =
  | ConnectEvent
  | ConnectedEvent
  | DisconnectEvent
  | ConnectionClosedEvent
  | ReceivedDataEvent
  | AddTickerEvent
  | RemoveTickerEvent;

const closeConnection = ({ socket, symbols }: ConnectedState) => {
  socket.close();
  for (const price of Object.values(symbols)) {
    price.stop();
  }
};

/**
 * A multi-symbol, multi-client stock tickers machine modelling active subscriptions and API integration.
 */
export const tickerMachine = defineMachine<TickersState, TickersEvent>({
  initialState: { name: "disconnected", url: undefined! },
  states: {
    disconnected: {
      on: {
        CONNECT: {
          to: "connecting",
          data: ({ state }) => ({ url: state.url }),
        },
      },
    },
    connecting: {
      onEnter: ({ state, send }) => {
        // connect to remote service and wait for it to open
        const socket = new WebSocket(state.url);
        const listeners = new AbortController();
        const { signal } = listeners;
        socket.addEventListener(
          "open",
          () => send({ type: "CONNECTED", socket }),
          { signal },
        );
        socket.addEventListener(
          "close",
          () => send({ type: "CONNECTION_CLOSED" }),
          { signal },
        );

        return () => {
          listeners.abort();
          // once open, the socket belongs to the connected state
          if (socket.readyState !== WebSocket.OPEN) {
            socket.close();
          }
        };
      },
      on: {
        CONNECTED: {
          to: "connected",
          data: ({ state, event }) => ({
            url: state.url,
            socket: event.socket,
            symbols: {},
            subscriptions: {},
          }),
        },
        DISCONNECT: {
          to: "disconnected",
          data: ({ state }) => ({ url: state.url }),
        },
        CONNECTION_CLOSED: {
          to: "disconnected",
          data: ({ state }) => ({
            url: state.url,
            errorMessage: "Unable to connect",
          }),
        },
      },
    },
    connected: {
      onEnter: ({ state, send }) => {
        // the state is re-entered whenever tickers change, so this effect
        // only listens to the socket, and transitions out of the state close it
        const listeners = new AbortController();
        const { signal } = listeners;
        state.socket.addEventListener(
          "message",
          (e) => send({ type: "RECEIVED_DATA", data: e.data }),
          { signal },
        );
        state.socket.addEventListener(
          "close",
          () => send({ type: "CONNECTION_CLOSED" }),
          { signal },
        );

        return () => listeners.abort();
      },
      on: {
        ADD_TICKER: [
          {
            to: "connected",
            when: ({ state, event }) => !(event.symbol in state.symbols),
            data: ({ state, event }) => ({
              ...state,
              symbols: {
                ...state.symbols,
                [event.symbol]: priceMachine.newInstance().start(),
              },
              subscriptions: {
                ...state.subscriptions,
                [event.subscriptionId]: event.symbol,
              },
            }),
            onTransition: ({ state, event }) => {
              // subscribe for the new symbol
              state.socket.send(`subscribe:${event.symbol}`);
            },
          },
          {
            to: "connected",
            data: ({ state, event }) => ({
              ...state,
              subscriptions: {
                ...state.subscriptions,
                [event.subscriptionId]: event.symbol,
              },
            }),
          },
        ],
        REMOVE_TICKER: [
          {
            to: "connected",
            when: ({ state, event }) => {
              const symbol = state.subscriptions[event.subscriptionId];
              const symbols = Object.values(state.subscriptions);
              return (
                event.subscriptionId in state.subscriptions &&
                symbols.filter((it) => it === symbol).length === 1
              );
            },
            data: ({ state, event }) => {
              const { [event.subscriptionId]: symbol, ...subscriptions } =
                state.subscriptions;
              const { [symbol]: ticker, ...symbols } = state.symbols;
              ticker.stop();
              return {
                ...state,
                symbols,
                subscriptions,
              };
            },
            onTransition: ({ state, event }) => {
              // unsubscribe for the symbol
              state.socket.send(
                `unsubscribe:${state.subscriptions[event.subscriptionId]}`,
              );
            },
          },
          {
            to: "connected",
            when: ({ state, event }) =>
              event.subscriptionId in state.subscriptions,
            data: ({ state, event }) => {
              const { [event.subscriptionId]: symbol, ...subscriptions } =
                state.subscriptions;
              return {
                ...state,
                subscriptions,
              };
            },
          },
        ],
        RECEIVED_DATA: {
          to: "connected",
          reenter: false,
          onTransition: ({ state, event }) => {
            // event.data looks something like
            // this "BBBB:23.4,CCCC:234.1,BBBB:19.7,DDDD:256.1"
            // format "<symbol>:<price>[,<symbol>:<price>]*"
            const ticks = event.data.split(",").map((it) => it.split(":"));
            for (const [symbol, price] of ticks) {
              state.symbols[symbol]?.send({
                type: "TICK",
                price: Number.parseFloat(price),
                timeValid: 5_000,
              });
            }
          },
        },
        DISCONNECT: {
          to: "disconnected",
          data: ({ state }) => ({ url: state.url }),
          onTransition: ({ state }) => closeConnection(state),
        },
        CONNECTION_CLOSED: {
          to: "disconnected",
          data: ({ state }) => ({
            url: state.url,
            errorMessage: "Connection lost",
          }),
          onTransition: ({ state }) => closeConnection(state),
        },
      },
    },
  },
  onStop: ({ state }) => {
    if (state.name === "connected") {
      closeConnection(state);
    }
  },
});
