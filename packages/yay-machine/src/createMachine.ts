import { defineMachine } from "./defineMachine.js";
import type { MachineDefinitionConfig } from "./MachineDefinitionConfig.js";
import type { MachineEvent } from "./MachineEvent.js";
import type { MachineInstance } from "./MachineInstance.js";
import type { MachineState } from "./MachineState.js";

/**
 * Creates a machine instance.
 * Wrapper around `defineMachine(...).newInstance()`
 * @param definitionConfig describes the machine prototype; it's states and how it responds to events
 * @returns the machine definition, which can be used to create new machine instances
 */
export const createMachine = <
  StateType extends MachineState,
  EventType extends MachineEvent,
>(
  definitionConfig: MachineDefinitionConfig<StateType, EventType>,
): MachineInstance<StateType, EventType> => {
  return defineMachine(definitionConfig).newInstance();
};
