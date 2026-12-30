import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const APP = path.resolve(__dirname, "../../src/app");
const files = (fs.readdirSync(APP, { recursive: true }) as string[]).map((f) => f.split(path.sep).join("/"));
const signedIn = files.filter((f) => /^\((admin|clinic)\)\/.*page\.tsx$/.test(f));

describe("loading screens", () => {
  it.each(signedIn)("%s has its own skeleton", async (page) => {
    const file = path.join(APP, path.dirname(page), "loading.tsx");
    expect(fs.existsSync(file), file).toBe(true);
    const { default: Loading } = (await import(file)) as { default: ComponentType };
    const html = renderToStaticMarkup(createElement(Loading));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading"');
    expect(html).toContain("skeleton");
  });

  it("no screen waits on the words Loading…", () => {
    const plain = files.filter((f) => f.endsWith(".tsx") && fs.readFileSync(path.join(APP, f), "utf8").includes(">Loading…<"));
    expect(plain).toEqual([]);
  });
});
