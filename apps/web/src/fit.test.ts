import { READABLE_ZOOM, tabletView } from "./lib/fit";

const pad = { top: 64, side: 16 };

describe("tablet view", () => {
  it("fills the width of a tall sketch instead of shrinking it to fit the height", () => {
    const view = tabletView({ width: 532, height: 700 }, { left: 0, top: 0, right: 500, bottom: 2000 }, pad);
    expect(view.zoom).toBe(1);
    // The sketch's top-left lands just inside the padding.
    expect((0 + view.scrollX) * view.zoom).toBe(16);
    expect((0 + view.scrollY) * view.zoom).toBe(64);
  });

  it("never goes below a readable zoom, even for a wide board", () => {
    const view = tabletView({ width: 600, height: 800 }, { left: -100, top: 40, right: 2900, bottom: 900 }, pad);
    expect(view.zoom).toBe(READABLE_ZOOM);
    expect((-100 + view.scrollX) * view.zoom).toBeCloseTo(16);
    expect((40 + view.scrollY) * view.zoom).toBeCloseTo(64);
  });

  it("does not blow a small sketch up past 100%, and centres it", () => {
    const view = tabletView({ width: 800, height: 800 }, { left: 0, top: 0, right: 200, bottom: 100 }, pad);
    expect(view.zoom).toBe(1);
    expect(view.scrollX).toBe(300);
  });
});
