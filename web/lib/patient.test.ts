import { describe, expect, it } from "vitest";
import { patient } from "./patient";

const answers = (...list: (number | Error)[]) => {
  let asked = 0;
  const ask = async () => {
    const next = list[Math.min(asked++, list.length - 1)];
    if (next instanceof Error) throw next;
    return new Response(null, { status: next });
  };
  return { ask, asked: () => asked };
};

describe("waiting for an API that was asleep", () => {
  it("asks again while the host says nobody is there", async () => {
    const api = answers(502, 503, new Error("refused"), 200);
    expect((await patient(api.ask, 1000, 1)).status).toBe(200);
    expect(api.asked()).toBe(4);
  });
  it("takes the API's own answer the first time, even a bad one", async () => {
    for (const status of [200, 401, 404, 500]) {
      const api = answers(status);
      expect((await patient(api.ask, 1000, 1)).status).toBe(status);
      expect(api.asked()).toBe(1);
    }
  });
  it("gives up in the end", async () => {
    expect((await patient(answers(502).ask, 20, 5)).status).toBe(502);
    await expect(patient(answers(new Error("refused")).ask, 20, 5)).rejects.toThrow("refused");
  });
});
