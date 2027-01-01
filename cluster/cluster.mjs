// The five-node cluster on the profile.
//
//   node cluster/cluster.mjs draw                         redraw from state.json
//   node cluster/cluster.mjs step issues.json replies.json   apply what visitors asked for
//
// Visitors open an issue titled "crash <node>" or "pick up <node>". The rules
// are Raft's, roughly: a leader needs three of five up, a new leader means a
// new term, and whoever wakes first wins the vote.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { draw } from "./draw.mjs";

const file = (path) => fileURLToPath(new URL(path, import.meta.url));

export const NODES = ["coder", "economist", "organiser", "tailor", "penguin"];
export const QUORUM = 3;
const REST = 24 * 60 * 60 * 1000; // a node that is down gets picked up after a day
const KEEP = 4; // lines of log kept on the profile

// What I sound like, depending on who is leading.
const SAYS = {
  coder: "Code is how I find out whether an idea about people actually holds up.",
  economist: "Economics is the habit of asking what people will actually do, not what we hope they'll do.",
  organiser: "The hardest part of any system isn't the code. It's who gets to decide.",
  tailor: "Wait, should I just become a bespoke tailor? Hand-stitching lapels looks therapeutic...",
  penguin: "Let's be real, I live in the terminal. Time to rice my dotfiles and automate everything.",
};

const up = (state) => NODES.filter((name) => !state.nodes[name].down);

function elect(state, random) {
  const awake = up(state);
  if (awake.length < QUORUM) {
    state.leader = null;
    return "too few left to vote";
  }
  state.term += 1;
  state.leader = awake[Math.floor(random() * awake.length)];
  return `the ${state.leader} was elected`;
}

function record(state, text) {
  state.entry += 1;
  state.log = [{ term: state.term, text }, ...state.log].slice(0, KEEP);
}

export function crash(state, name, who, now, random) {
  if (state.nodes[name].down) return `The ${name} is already down. You could pick them up instead.`;
  state.nodes[name].down = new Date(now).toISOString();
  if (state.leader === name) {
    const result = elect(state, random);
    record(state, `${who} crashed the ${name}, ${result}`);
    return state.leader
      ? `You crashed the leader. The rest held an election and the ${state.leader} won term ${state.term}.`
      : "You crashed the leader, and there aren't three left to elect another. The cluster is stuck until somebody picks a comrade up.";
  }
  if (state.leader && up(state).length < QUORUM) {
    state.leader = null;
    record(state, `${who} crashed the ${name}, quorum lost`);
    return "That was one too many: fewer than three are up, so nobody can lead. The cluster is stuck until somebody picks a comrade up.";
  }
  record(state, `${who} crashed the ${name}`);
  return state.leader ? `The ${name} is down. The ${state.leader} still leads and the rest carry on.` : `The ${name} is down too. The cluster was already stuck.`;
}

export function pickUp(state, name, who, now, random) {
  if (!state.nodes[name].down) return `The ${name} is already up, but thank you, comrade.`;
  state.nodes[name].down = null;
  if (!state.leader && up(state).length >= QUORUM) {
    const result = elect(state, random);
    record(state, `${who} picked up the ${name}, ${result}`);
    return `You picked up the ${name}, which makes three: the cluster is back and the ${state.leader} leads term ${state.term}.`;
  }
  record(state, `${who} picked up the ${name}`);
  return state.leader ? `The ${name} is back on their feet. Solidarity.` : `The ${name} is back on their feet, but it takes ${QUORUM} to elect a leader. Pick up another?`;
}

export function step(state, issues, now = Date.now(), random = Math.random) {
  for (const name of NODES) {
    const { down } = state.nodes[name];
    if (down && now - Date.parse(down) >= REST) pickUp(state, name, "the cluster", now, random);
  }
  const replies = [];
  for (const issue of [...issues].sort((a, b) => a.number - b.number)) {
    const ask = /^(crash|pick up) ([a-z]+)$/.exec(issue.title.trim().toLowerCase());
    if (!ask || !NODES.includes(ask[2])) continue; // an ordinary issue: leave it alone
    if (issue.number <= state.seen) {
      replies.push({ number: issue.number, text: "This one is already in the log." });
      continue;
    }
    const login = issue.author?.login ?? "";
    const who = /^[A-Za-z0-9-]{1,39}$/.test(login) ? login : "somebody";
    const text = (ask[1] === "crash" ? crash : pickUp)(state, ask[2], who, now, random);
    state.seen = issue.number;
    replies.push({ number: issue.number, text: `${text}\n\nSee it on [the profile](https://github.com/ashfaqrafin) (the picture can take a few minutes to catch up).` });
  }
  return replies;
}

const ask = (what, name) => `<a href="https://github.com/ashfaqrafin/ashfaqrafin/issues/new?title=${encodeURIComponent(`${what} ${name}`)}&body=${encodeURIComponent("Just press Create. The cluster does the rest.")}">${name}</a>`;
const list = (what, names) => names.map((name) => ask(what, name)).join(" · ");

export function panel(state) {
  const awake = up(state), down = NODES.filter((name) => state.nodes[name].down);
  const alt = `A sketchbook page with five little drawings of me: ${NODES.join(", ")}. ${state.leader ? `The ${state.leader} is leading and holds the red flag.` : "Nobody is leading."}${down.length ? ` Down: ${down.join(", ")}.` : ""}`;
  const moves = [awake.length && `crash the ${list("crash", awake)}`, down.length && `pick up the ${list("pick up", down)}`].filter(Boolean);
  return `<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./img/cluster-dark.svg?v=${state.entry}">
    <img src="./img/cluster-light.svg?v=${state.entry}" alt="${alt}" width="640">
  </picture>
</p>

<p align="center">
  ${state.leader ? `<b>the ${state.leader} is leading</b> · term ${state.term} · ${awake.length} of ${NODES.length} up<br>\n  <em>“${SAYS[state.leader]}”</em>` : `<b>no quorum</b> · ${awake.length} of ${NODES.length} up<br>\n  <em>It takes ${QUORUM} to elect a leader. Somebody pick a comrade up.</em>`}
</p>

<p align="center">
  ${moves.join("<br>\n  ")}
</p>

\`\`\`txt
${state.log.map(({ term, text }) => `term ${term}  ${text}`).join("\n")}
\`\`\``;
}

function save(state) {
  for (const scheme of ["light", "dark"]) writeFileSync(file(`../img/cluster-${scheme}.svg`), draw(state, NODES, scheme));
  const readme = readFileSync(file("../README.md"), "utf8");
  const section = /(<!--START_SECTION:cluster-->)[\s\S]*?(<!--END_SECTION:cluster-->)/;
  if (!section.test(readme)) throw new Error("README.md has lost its cluster markers");
  writeFileSync(file("../README.md"), readme.replace(section, (_, open, close) => `${open}\n\n${panel(state)}\n\n${close}`));
  writeFileSync(file("./state.json"), `${JSON.stringify(state, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , command, issuesPath, repliesPath] = process.argv;
  const state = JSON.parse(readFileSync(file("./state.json"), "utf8"));
  if (command === "step") {
    const replies = step(state, JSON.parse(readFileSync(issuesPath, "utf8")));
    save(state);
    writeFileSync(repliesPath, JSON.stringify(replies));
  } else if (command === "draw") {
    save(state);
  } else {
    console.error("usage: cluster.mjs draw | step <issues.json> <replies.json>");
    process.exit(1);
  }
}
