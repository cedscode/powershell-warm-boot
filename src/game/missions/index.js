/** All huts in walking order. */
import jetty from "./01-jetty.js";
import pump from "./02-pump-house.js";
import radio from "./03-radio-hut.js";
import harbour from "./04-harbour-office.js";
import workshop from "./05-workshop.js";
import turbine from "./06-turbine-hall.js";
import keys from "./07-key-cabinet.js";
import cable from "./08-cable-hut.js";
import lighthouse from "./09-lighthouse.js";
import storm from "./10-storm-wall.js";

export const PODS = [jetty, pump, radio, harbour, workshop, turbine, keys, cable, lighthouse, storm];
export const ALL = PODS.flatMap(p => [...p.missions.map((m, i) => ({ ...m, pod: p.id, k: i + 1 })), ...(p.boss ? [{ ...p.boss, pod: p.id, k: p.missions.length + 1 }] : [])]);
export const byId = Object.fromEntries(ALL.map(m => [m.id, m]));
export const EGGS = ALL.flatMap(m => (m.eggs ?? []).map(e => ({ ...e, mission: m.id, pod: m.pod })));
export const eggById = Object.fromEntries(EGGS.map(e => [e.id, e]));
