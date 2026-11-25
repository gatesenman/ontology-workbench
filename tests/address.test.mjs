import {it,expect} from "vitest";
import {parseWorkbenchAddress,workbenchHash} from "../src/renderer/address.ts";

it("parses project and allowed views, and defaults safely",()=>{
  expect(parseWorkbenchAddress("")).toEqual({projectId:null,view:"projects"});
  expect(parseWorkbenchAddress("#view=projects")).toEqual({projectId:null,view:"projects"});
  expect(parseWorkbenchAddress("#project=abc&view=relations")).toEqual({projectId:"abc",view:"relations"});
  expect(parseWorkbenchAddress("#project=abc&view=not-a-view")).toEqual({projectId:"abc",view:"terms"});
  expect(parseWorkbenchAddress("#view=delivery")).toEqual({projectId:null,view:"delivery"});
  expect(workbenchHash("abc","terms")).toBe("#project=abc&view=terms");
  expect(workbenchHash(null,"projects")).toBe("#view=projects");
});
