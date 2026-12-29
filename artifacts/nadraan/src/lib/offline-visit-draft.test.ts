import { describe, expect, it } from "vitest";
import { canDiscard, canStartOnline, confirmedReceipt, definiteRejection, newDraft, transition, validateStoredDraft } from "./offline-visit-draft";
const scope = { userId: 3, organizationId: 4 };
const id = "f903f84b-5c51-43f2-a1b3-469105e9c0a1";
const draft = () => newDraft(scope, 5, id, "2026-01-01T00:00:00.000Z");
const ack = { clientActionId: id, userId: 3, organizationId: 4, customerId: 5,
  serverId: 7, code: "VIS-0007", status: "IN_PROGRESS", deleted: false, replayed: true };
describe("durable offline visit state contract (pure, not IndexedDB runtime)", () => {
  it("saves only minimal scope/customer/action/time and has no server receipt", () => {
    expect(draft()).toEqual({ ...scope, version: 1, revision: 0, clientActionId: id, customerId: 5,
      capturedAt: "2026-01-01T00:00:00.000Z", state: "pending", attempted: false, uncertainHistory: false });
    expect(validateStoredDraft(draft(), scope)).toEqual(draft());
    expect(() => validateStoredDraft({ ...draft(), notes:"extra" }, scope)).toThrow();
  });
  it("rejects cross-scope and invalid persisted state", () => {
    expect(() => validateStoredDraft(draft(), { ...scope, organizationId: 42 })).toThrow();
    expect(() => validateStoredDraft({ ...draft(), state:"sent" }, scope)).toThrow();
    expect(() => newDraft({ ...scope, organizationId:0 },5,id,draft().capturedAt)).toThrow();
  });
  it("create-if-absent and revision comparison reject stale replacement", () => {
    const a=draft();
    expect(transition(null,null,{kind:"save",draft:a})).toEqual(a);
    expect(() => transition(a,null,{kind:"save",draft:a})).toThrow();
    const sending=transition(a,a,{kind:"send"})!;
    expect(() => transition(sending,a,{kind:"send"})).toThrow();
    expect(() => transition(sending,sending,{kind:"remove"})).toThrow();
  });
  it("retry preserves original key, rejects stale callback, and only valid acknowledgement completes", () => {
    const a=draft(), sending=transition(a,a,{kind:"send"})!;
    const pending=transition(sending,sending,{kind:"uncertain"})!;
    expect(pending.state).toBe("uncertain");
    expect(pending.uncertainHistory).toBe(true);
    const retry=transition(pending,pending,{kind:"send"})!;
    expect(retry.clientActionId).toBe(a.clientActionId);
    expect(retry.customerId).toBe(a.customerId);
    const receipt=confirmedReceipt(retry,ack)!;
    expect(receipt).toEqual({serverId:7,code:"VIS-0007",status:"IN_PROGRESS",deleted:false});
    expect(confirmedReceipt(retry,{ ...ack,userId:99 })).toBeNull();
    expect(confirmedReceipt(retry,{ ...ack,clientActionId:"bad" })).toBeNull();
    expect(confirmedReceipt(retry,{ ...ack,serverId:0 })).toBeNull();
    expect(() => transition(retry,sending,{kind:"sent",receipt})).toThrow();
    const sent=transition(retry,retry,{kind:"sent",receipt})!;
    expect(sent.state).toBe("sent");
    expect(transition(sent,sent,{kind:"remove"})).toBeNull();
  });
  it("first exact pre-commit rejection can be explicitly discarded; generic errors are uncertain", () => {
    const a=draft(), sending=transition(a,a,{kind:"send"})!;
    expect(definiteRejection(a,404,{error:"مشتری مورد نظر یافت نشد"})).toBe(true);
    expect(definiteRejection(a,404,{error:"Not found"})).toBe(false);
    expect(definiteRejection(a,409,{error:"شناسه اقدام قبلاً برای پیش‌نویس دیگری ثبت شده است"})).toBe(false);
    expect(definiteRejection(a,500,{error:"مشتری مورد نظر یافت نشد"})).toBe(false);
    const failed=transition(sending,sending,{kind:"failed"})!;
    expect(canDiscard(failed)).toBe(true);
    expect(transition(failed,failed,{kind:"remove"})).toBeNull();
    expect(transition(failed,failed,{kind:"send"})!.clientActionId).toBe(id);
    expect(transition(a,a,{kind:"remove"})).toBeNull();
  });
  it("unknown result and interrupted sending remain correlated even after a later rejection", () => {
    const a=draft(), first=transition(a,a,{kind:"send"})!;
    const unknown=transition(first,first,{kind:"uncertain"})!;
    expect(validateStoredDraft(unknown,scope)).toEqual(unknown);
    expect(canDiscard(unknown)).toBe(false);
    expect(definiteRejection(unknown,404,{error:"مشتری مورد نظر یافت نشد"})).toBe(false);
    const retry=transition(unknown,unknown,{kind:"send"})!;
    expect(retry.uncertainHistory).toBe(true);
    expect(retry.clientActionId).toBe(id);
    expect(()=>transition(retry,retry,{kind:"failed"})).toThrow();
    expect(()=>transition(retry,retry,{kind:"remove"})).toThrow();
    const interrupted=transition(first,first,{kind:"send"})!;
    expect(interrupted.uncertainHistory).toBe(true);
    expect(()=>transition(interrupted,interrupted,{kind:"failed"})).toThrow();
    const {uncertainHistory:_,...old}=first;
    expect(validateStoredDraft(old,scope)).toMatchObject({clientActionId:id,state:"uncertain",uncertainHistory:true});
  });
  it("ordinary online start requires live connectivity and loaded scope; conflicts are not ordinary submits", () => {
    const a=draft();
    expect(canStartOnline(true,false,null,5)).toBe(false);
    expect(canStartOnline(false,true,null,5)).toBe(false);
    expect(canStartOnline(true,true,a,5)).toBe(false);
    expect(canStartOnline(true,true,a,6)).toBe(true);
    expect(canStartOnline(true,true,null,5)).toBe(true);
    expect(canStartOnline(true,true,null,0)).toBe(false);
  });
});
