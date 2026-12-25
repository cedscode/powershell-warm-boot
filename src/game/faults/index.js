/** Everything that can go wrong in a storm watch, see fault.js. This file only collects, so that the report can count without starting a server. */
import services from "./services.js";
import machine from "./machine.js";
import network from "./network.js";
import people from "./people.js";

export const FAULTS = [...services, ...machine, ...network, ...people];
export const faultById = Object.fromEntries(FAULTS.map(f => [f.id, f]));
