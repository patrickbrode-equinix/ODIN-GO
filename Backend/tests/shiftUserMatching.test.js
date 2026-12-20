import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findExistingUserForEmployeeName, buildProvisioningAssessment } from "../services/shiftUserProvisioning.service.js";

const alkozai = {
  id: 1, first_name: "Mohammad", last_name: "Alkozai",
  email: "mohammad.alkozai@eu.equinix.com", login_name: "mohammad.alkozai@eu.equinix.com",
  username: "mohammad.alkozai", approved: true, is_admin: false, is_root: false,
};

describe("Excel-Name zu bestehendem ODIN-Benutzer", () => {
  it("'Alkozai, Mohammad Mehdi' (zweiter Vorname im Excel) trifft Benutzer 'Mohammad Alkozai'", () => {
    const match = findExistingUserForEmployeeName("Alkozai, Mohammad Mehdi", [alkozai]);
    assert.ok(match, "must match the existing user");
    assert.equal(match.user.email, "mohammad.alkozai@eu.equinix.com");
  });

  it("legt damit keinen Doppel-Benutzer an", () => {
    const result = buildProvisioningAssessment({
      employees: [{ employeeName: "Alkozai, Mohammad Mehdi" }],
      existingUsers: [alkozai],
    });
    const list = result.assessments ?? result;
    assert.ok(list.every((entry) => entry.action !== "create"), `unexpected create: ${JSON.stringify(list)}`);
  });

  it("gleicher Nachname, anderer Vorname bleibt getrennt", () => {
    assert.equal(findExistingUserForEmployeeName("Alkozai, Ali", [alkozai]), null);
  });

  it("gleicher Vorname, anderer Nachname bleibt getrennt", () => {
    assert.equal(findExistingUserForEmployeeName("Mohammad Kaya", [alkozai]), null);
  });
});
