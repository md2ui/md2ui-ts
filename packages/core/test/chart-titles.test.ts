// A line right above a list is its chart's title when the two chart together (md2ui
// ee4017e; md2ui's `tests/chart_units_tests.py`). A unit or series line the list needs
// always joins, past a blank line too; over a list that charts anyway only a line ending
// in `:` or declaring a unit does. A heading or prose between keeps them apart, and a
// title closing a `[ ]` stays in the author's group.
import { describe, expect, it } from "vitest";
import { groupDocument } from "../src/group/grouper.ts";
import type { GroupNode } from "../src/group/node.ts";

const walk = (n: GroupNode): GroupNode[] => [n, ...n.children.flatMap(walk)];
const charts = (md: string): GroupNode[] => walk(groupDocument(md)).filter((n) => n.chart_group);
/** Whether the line `title` is in one group with the chart, not its sibling on the page. */
const titled = (md: string, title: string): boolean => {
  const root = groupDocument(md);
  return walk(root).some((n) => {
    const kids = n.children.map((k) => (k.content === title ? title : k.chart_group));
    return (
      (n !== root && kids.length === 2 && kids[0] === title && kids[1] === true) ||
      (n.chart_group && kids.includes(title))
    );
  });
};

const STORAGE = "Storage (GB):\n- Photos: 40\n- Apps: 20\n- Mail: 5\n";

describe("a line right above a list", () => {
  it("declares its unit, past a blank line too", () => {
    for (const md of [STORAGE, STORAGE.replace(":\n", ":\n\n")]) {
      const found = charts(md);
      expect(found, md).toHaveLength(1);
      expect(found[0]?.chart_data?.["display_unit"], md).toBe("GB");
      expect(titled(md, "Storage (GB):"), md).toBe(true);
    }
  });

  it("names its series", () => {
    const found = charts("Sales, Net income:\n\n- FY20: $1B, $2B\n- FY21: $3B, $4B\n");
    expect(found.map((c) => c.chart_data?.series)).toEqual([["Sales", "Net income"]]);
  });

  it("titles a list that charts anyway only when it ends in a colon", () => {
    const usage = "Usage today:\n\n- CPU: 40%\n- RAM: 70%\n- Swap: 20%\n";
    expect(titled(usage, "Usage today:")).toBe(true);
    const caption = usage.replace("Usage today:", "_Usage today, all hosts_");
    expect(charts(caption)).toHaveLength(1);
    expect(titled(caption, "_Usage today, all hosts_"), "no colon, no title").toBe(false);
  });

  it("is kept from the list by a heading or prose between", () => {
    const rows = "\n\n- Photos: 40\n- Apps: 20\n- Mail: 5\n";
    expect(charts(`Storage (GB):\n\n## Disk${rows}`)).toEqual([]);
    expect(charts(`Storage (GB):\n\nMost of it is photos.${rows}`)).toEqual([]);
  });

  it("stays in the group it closes", () => {
    expect(charts("[\nIntro.\nStorage (GB):\n]\n- Photos: 40\n- Apps: 20\n- Mail: 5\n")).toEqual(
      [],
    );
  });
});
