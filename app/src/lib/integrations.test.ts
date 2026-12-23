import test from "node:test";import assert from "node:assert/strict";import {SOCIAL,TITAN,dailyCapValid} from "./integrations.ts";
test("social list complete",()=>{assert.equal(SOCIAL.length,9);assert.ok(SOCIAL.every(s=>s.secretNames.length>=2&&s.approval.length>10))});
test("titan settings",()=>{assert.equal(TITAN.smtpHost,"smtp.titan.email");assert.equal(TITAN.smtpPort,465);assert.equal(TITAN.imapPort,993)});
test("cap user-set sane",()=>{assert.ok(dailyCapValid(20));assert.ok(!dailyCapValid(0));assert.ok(!dailyCapValid(1000))});
