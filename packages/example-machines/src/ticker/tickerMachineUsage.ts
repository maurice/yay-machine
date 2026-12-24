import { tickerMachine } from "./tickerMachine";

const ticker = tickerMachine
  .newInstance({
    initialState: {
      name: "disconnected",
      url: "wss://yay-machine.js.org/prices",
    },
  })
  .start();

ticker.subscribe(({ state, event }) => {
  if (event?.type === "CONNECTED") {
    ticker.send({
      type: "ADD_TICKER",
      symbol: "YAAY",
      subscriptionId: "sub-1",
    });
  } else if (state.name === "connected" && event?.type === "ADD_TICKER") {
    state.symbols[event.symbol].subscribe(({ state }) => {
      if (state.name === "live") {
        console.log(
          "YAAY price went %s and is now %s",
          state.change,
          state.price,
        );
      } else if (state.name === "stale") {
        console.log("YAAY price is stale %s", state.price);
      }
    });
  }
});

ticker.send({ type: "CONNECT" });

// later...
// ticker.send({ type: "DISCONNECT" });
