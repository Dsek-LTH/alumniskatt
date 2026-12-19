import { expect, test } from "bun:test";
import { initials, initialsLogo } from "./logos.ts";

test("rows without a picture get initials", () => {
    expect(initials("Kalle Anka")).toBe("KA");
    expect(initials("Mojito")).toBe("MO");
    expect(initials("Öl")).toBe("ÖL");
    expect(initialsLogo("Mojito")).toMatch(/^initials:MO:[0-2]$/);
    expect(initialsLogo("Mojito")).toBe(initialsLogo("Mojito"));
});
