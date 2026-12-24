/**
 * Type-level tests of the types a consumer resolves for yay-machine.
 * `typescript.test.ts` copies this file into each consumer project, and it's
 * also type-checked here against the library's sources.
 *
 * Every `expectType` must hold and every `@ts-expect-error` must find an
 * error. If the package's types don't resolve, its imports become `any`, so
 * the `IsAny` checks fail and the directives go unused.
 */
import {
  YayMachine,
  createMachine,
  defineMachine,
  type EventPayload,
  type ExtractEvent,
  type ExtractState,
  type MachineDefinition,
  type MachineEvent,
  type MachineInstance,
  type MachineInstanceOf,
  type MachineState,
  type OneOrMore,
  type StateData,
  type SubscriberParams,
  type Unsubscribe,
} from "yay-machine";

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type IsAny<T> = 0 extends 1 & T ? true : false;
const expectType = <_ extends true>(): void => {};

interface LoggedOutState {
  readonly name: "loggedOut";
}
interface LoggedInState {
  readonly name: "loggedIn";
  readonly username: string;
}
type AuthState = LoggedOutState | LoggedInState;
interface LoginEvent {
  readonly type: "LOGIN";
  readonly username: string;
}
interface LogoutEvent {
  readonly type: "LOGOUT";
}
type AuthEvent = LoginEvent | LogoutEvent;

const authMachine = defineMachine<AuthState, AuthEvent>({
  initialState: { name: "loggedOut" },
  states: {
    loggedOut: {
      on: {
        LOGIN: {
          to: "loggedIn",
          data: ({ event }) => ({ username: event.username }),
        },
      },
    },
    loggedIn: { on: { LOGOUT: { to: "loggedOut" } } },
  },
});
const auth = authMachine.newInstance().start();

// the exports have real types, not `any`
expectType<Equals<IsAny<typeof defineMachine>, false>>();
expectType<Equals<IsAny<typeof createMachine>, false>>();
expectType<Equals<IsAny<typeof YayMachine.subtle.MDC>, false>>();

// definitions, instances, state and subscribers
expectType<
  Equals<typeof authMachine, MachineDefinition<AuthState, AuthEvent>>
>();
expectType<Equals<typeof auth, MachineInstance<AuthState, AuthEvent>>>();
expectType<
  Equals<
    MachineInstanceOf<typeof authMachine>,
    MachineInstance<AuthState, AuthEvent>
  >
>();
expectType<
  Equals<
    ReturnType<typeof createMachine<AuthState, AuthEvent>>,
    MachineInstance<AuthState, AuthEvent>
  >
>();
expectType<Equals<typeof auth.state, AuthState>>();
expectType<Equals<ReturnType<typeof auth.subscribe>, Unsubscribe>>();
expectType<
  Equals<
    Parameters<Parameters<typeof auth.subscribe>[0]>[0],
    SubscriberParams<AuthState, AuthEvent>
  >
>();
expectType<
  Equals<SubscriberParams<AuthState, AuthEvent>["event"], AuthEvent | undefined>
>();
expectType<
  Equals<(typeof auth)[typeof YayMachine.subtle.MDC]["initialState"], AuthState>
>();

// type utilities
expectType<Equals<ExtractState<AuthState, "loggedIn">, LoggedInState>>();
expectType<Equals<ExtractEvent<AuthEvent, "LOGIN">, LoginEvent>>();
expectType<
  Equals<StateData<AuthState, "loggedIn">, Omit<LoggedInState, "name">>
>();
expectType<Equals<StateData<AuthState, "loggedOut">, never>>();
expectType<
  Equals<EventPayload<AuthEvent, "LOGIN">, Omit<LoginEvent, "type">>
>();
expectType<Equals<OneOrMore<number>, number | readonly number[]>>();
export const someState: MachineState = auth.state;
export const someEvent: MachineEvent = { type: "LOGOUT" } satisfies AuthEvent;

// narrowing on the state's name
if (auth.state.name === "loggedIn") {
  expectType<Equals<typeof auth.state, LoggedInState>>();
}

// mistakes are type errors
defineMachine<AuthState, AuthEvent>({
  initialState: { name: "loggedOut" },
  states: {
    loggedOut: {
      on: {
        // @ts-expect-error -- "loggedIn" has data, so this needs a data callback
        LOGIN: { to: "loggedIn" },
      },
    },
  },
});
defineMachine<AuthState, AuthEvent>({
  // @ts-expect-error -- "admin" isn't a state
  initialState: { name: "admin" },
  states: {},
});
// @ts-expect-error -- "REGISTER" isn't an event
auth.send({ type: "REGISTER" });
// @ts-expect-error -- LOGIN needs a username
auth.send({ type: "LOGIN" });
// @ts-expect-error -- username only exists on the loggedIn state
export const username: string = auth.state.username;
// @ts-expect-error -- a definition can't receive events
authMachine.send({ type: "LOGOUT" });
// @ts-expect-error -- state is read-only
auth.state = { name: "loggedOut" };
