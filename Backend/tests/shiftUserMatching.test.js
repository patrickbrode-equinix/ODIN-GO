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

describe("Excel name without the second given name (3-Monats-Datei)", () => {
  const withoutLogin = { ...{
    id: 2, first_name: "Mohammad", last_name: "Alkozai", email: "m.alkozai.private@example.invalid",
    username: "malkozai", approved: true, is_admin: false, is_root: false,
  } };

  it("trifft den Benutzer auch ohne Login-Name, wenn E-Mail und Login abweichen", () => {
    const match = findExistingUserForEmployeeName("Alkozai, Mohammad Mehdi", [withoutLogin]);
    assert.ok(match, "matched by first given name + last name");
    assert.equal(match.user.id, 2);
  });

  it("ist bei zwei gleichnamigen Benutzern mehrdeutig und legt keinen Treffer fest", () => {
    const twin = { ...withoutLogin, id: 3, email: "other@example.invalid", username: "malkozai2" };
    assert.equal(findExistingUserForEmployeeName("Alkozai, Mohammad Mehdi", [withoutLogin, twin]), null);
  });
});
