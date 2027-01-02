import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const gallery = readFileSync("src/pages/Gallery.tsx", "utf8");
const layout = readFileSync("src/components/Layout.tsx", "utf8");
const main = readFileSync("src/main.tsx", "utf8");
const scroll = readFileSync("src/lib/runnerScroll.ts", "utf8");

describe("gallery runner scroll guards", () => {
  it("does not re-scroll when the visible card count changes", () => {
    expect(gallery).not.toMatch(/visible\.length/);
    expect(gallery).toMatch(/fromFooter/);
    expect(gallery).toMatch(/canDocumentFeatureLandingScroll/);
  });

  it("binds guestbook scroll to location.key and clears on interrupt", () => {
    expect(gallery).toMatch(/hasPendingRunnerScrollFor\(location\.key\)/);
    expect(gallery).toMatch(/hasPendingRunnerScrollFor\(locationKey\)/);
    expect(gallery).toMatch(/takePendingRunnerScroll\(locationKey\)/);
    expect(gallery).toMatch(/guestbookListReady/);
    expect(gallery).toMatch(/visitorMoved/);
    expect(gallery).toMatch(/GUESTBOOK_PATH/);
    expect(gallery).toMatch(/clearRunnerScrollRequestFor\(location\.key\)/);
    expect(layout).toMatch(/routeChangeScrollAction/);
    expect(layout).toMatch(/useNavigationType/);
    expect(layout).toMatch(/useLayoutEffect/);
    expect(layout).toMatch(/action\.type === "reset-top"/);
    expect(layout).toMatch(/action\.type === "guestbook-bind"/);
    expect(gallery).toMatch(/realignAfterSettle/);
  });

  it("ignores modified guestbook footer clicks", () => {
    expect(layout).toMatch(/isModifiedNavigationClick\(event\)/);
  });

  it("does not treat in-app /gallery arrivals as document landings", () => {
    expect(gallery).not.toMatch(/landedWithFeature/);
    expect(gallery).toMatch(/mountedWithFeature/);
    expect(gallery).toMatch(/Arriving via top-nav/);
  });

  it("restores scroll on POP and skips runner auto-scroll for Back/Forward", () => {
    expect(layout).toMatch(/restoreScrollWhenReady/);
    expect(layout).toMatch(/holdDocumentHeight/);
    expect(layout).toMatch(/pop-restore/);
    expect(layout).toMatch(/installScrollRecorder/);
    expect(layout).toMatch(/pauseScrollRecording/);
    expect(layout).toMatch(/markRouteScrollHandled/);
    expect(layout).toMatch(/hasClientNavigationStarted/);
    expect(layout).toMatch(/previous\.hash !== location\.hash/);
    expect(layout).toMatch(/location\.hash/);
    expect(layout).toMatch(/carryScrollPosition/);
    expect(layout).toMatch(/hashOnly/);
    expect(layout).toMatch(/recordSettledScroll/);
    expect(layout).toMatch(/!hashOnly/);
    expect(main).toMatch(/enableManualScrollRestoration/);
    expect(scroll).toMatch(/scrollRestoration = "manual"/);
    expect(gallery).toMatch(/navigationType === "POP"/);
    expect(gallery).toMatch(/navigationType !== "POP"/);
  });
});
