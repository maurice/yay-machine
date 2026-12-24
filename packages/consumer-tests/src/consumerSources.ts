/**
 * The same toggle machine in each flavour a consumer might write it.
 * Every variant ends in the "on" state.
 */

const machineConfig = `{
  initialState: { name: "off" },
  states: {
    off: { on: { TOGGLE: { to: "on" } } },
    on: { on: { TOGGLE: { to: "off" } } },
  },
}`;

export const EXPECTED_STATE = "on";

const jsBody = `const machine = defineMachine(${machineConfig}).newInstance().start();
machine.send({ type: "TOGGLE" });`;

export const esmSource = `import { defineMachine } from "yay-machine";

${jsBody}
console.log(machine.state.name);
`;

export const cjsSource = `const { defineMachine } = require("yay-machine");

${jsBody}
console.log(machine.state.name);
`;

export const browserSource = `import { defineMachine } from "yay-machine";

${jsBody}
document.body.dataset.state = machine.state.name;
`;

/**
 * Loads both builds, as a project with ESM and CommonJS dependencies can, and
 * reads the ESM build's machine through the CommonJS build's `MDC` key
 */
export const dualBuildSource = `import { createRequire } from "node:module";
import { defineMachine } from "yay-machine";

const { YayMachine } = createRequire(import.meta.url)("yay-machine");

${jsBody}
const config = machine[YayMachine.subtle.MDC];
console.log(config ? machine.state.name : "CommonJS build's MDC key not found");
`;

/**
 * Fails to type-check unless real types are resolved: an unresolved or
 * `any`-typed import would make the `@ts-expect-error` unused.
 */
export const typedSource = `import { defineMachine, type MachineInstance } from "yay-machine";

interface ToggleState {
  readonly name: "off" | "on";
}

interface ToggleEvent {
  readonly type: "TOGGLE";
}

const toggle = defineMachine<ToggleState, ToggleEvent>(${machineConfig});

const machine: MachineInstance<ToggleState, ToggleEvent> = toggle
  .newInstance()
  .start();
machine.send({ type: "TOGGLE" });

export const sendsUnknownEvent = () => {
  // @ts-expect-error -- "FLIP" is not a ToggleEvent
  machine.send({ type: "FLIP" });
};

const name: ToggleState["name"] = machine.state.name;
console.log(name);
`;

/**
 * A CommonJS module, so its import resolves through the `require` condition,
 * typed with the `MachineInstance` it gets from there
 */
export const typedCjsHelperSource = `import {
  type MachineEvent,
  type MachineInstance,
  type MachineState,
  YayMachine,
} from "yay-machine";

export const initialStateOf = <
  StateType extends MachineState,
  EventType extends MachineEvent,
>(
  machine: MachineInstance<StateType, EventType>,
): StateType => machine[YayMachine.subtle.MDC].initialState;
`;

/** Passes a machine from the `import` condition's types to the helper */
export const typedDualTypesSource = `import { createMachine } from "yay-machine";
import { initialStateOf } from "./helper.cjs";

interface ToggleState {
  readonly name: "off" | "on";
}

const machine = createMachine<ToggleState, { readonly type: "TOGGLE" }>(${machineConfig});

const initialState: ToggleState = initialStateOf(machine);
console.log(initialState.name);
`;
