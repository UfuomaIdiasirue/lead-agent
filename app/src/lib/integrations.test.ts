import test from "node:test";import assert from "node:assert/strict";import {SOCIAL,SPACEMAIL,dailyCapValid} from "./integrations.ts";
test("social list complete",()=>{assert.equal(SOCIAL.length,9);assert.ok(SOCIAL.every(s=>s.secretNames.length>=2&&s.approval.length>10))});
test("spacemail settings",()=>{assert.equal(SPACEMAIL.smtpHost,"mail.spacemail.com");assert.equal(SPACEMAIL.smtpPort,465);assert.equal(SPACEMAIL.imapHost,"mail.spacemail.com");assert.equal(SPACEMAIL.imapPort,993);assert.deepEqual(SPACEMAIL.secretNames,["SMTP_USER","SMTP_PASS"])});
test("cap user-set sane",()=>{assert.ok(dailyCapValid(20));assert.ok(!dailyCapValid(0));assert.ok(!dailyCapValid(1000))});
