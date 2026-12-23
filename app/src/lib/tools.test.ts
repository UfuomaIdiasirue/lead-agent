
import test from "node:test";import assert from "node:assert";
import {waLink,fillTemplate,landingHtml,invoiceTotals,READINESS} from "./tools.ts";
test("wa.me only user number",()=>{assert.equal(waLink("+234 705 910 7858","hi there"),"https://wa.me/2347059107858?text=hi%20there");assert.equal(waLink("","x"),"")});
test("template placeholders",()=>{assert.match(fillTemplate("Hi {name} {offer}",{name:"Ada"}),/Ada \[offer\]/)});
test("landing escapes",()=>{assert.match(landingHtml({headline:"<b>x</b>",sub:"s",offer:"o",cta:"Go",ctaUrl:"https://e.com",magnet:"m"}),/&lt;b&gt;/)});
test("invoice totals",()=>{assert.deepEqual(invoiceTotals([{qty:2,price:50}],10),{sub:100,tax:10,total:110})});
test("readiness honest",()=>{assert.ok(READINESS.some(r=>r.id==="telegram"&&/start your bot first/.test(r.notes)))});
