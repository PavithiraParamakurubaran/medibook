import { describe, it, expect } from "vitest";

describe("MediBook Backend Testing", () => {
  it("should run the testing environment successfully", () => {
    expect(true).toBe(true);
  });

  it("should confirm that MediBook is ready for API testing", () => {
    const projectName = "MediBook";

    expect(projectName).toBe("MediBook");
  });
});