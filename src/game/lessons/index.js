/** What every mission teaches: { a1: { cards: [card(...), ...], steps: ["gci", "gc help", ...] }, ... } */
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

export const LESSONS = { ...jetty, ...pump, ...radio, ...harbour, ...workshop, ...turbine, ...keys, ...cable, ...lighthouse, ...storm };
