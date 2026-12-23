import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getFloorOrderStatusTone,
  getStagingOrderStatusTone,
  getConfirmedBatchTextTone,
  getOrderHeaderToneClasses,
} from "./coilOrderStatusStyle.ts";

describe("coilOrderStatusStyle", () => {
  it("maps Floor ('จ่ายออก') order header statuses to red / yellow / green", () => {
    assert.equal(
      getFloorOrderStatusTone({
        isOfficeConfirmed: false,
        hasFloorSelection: false,
        isFloorLocked: false,
      }),
      "red"
    );

    assert.equal(
      getFloorOrderStatusTone({
        isOfficeConfirmed: false,
        hasFloorSelection: true,
        isFloorLocked: false,
      }),
      "yellow"
    );

    assert.equal(
      getFloorOrderStatusTone({
        isOfficeConfirmed: false,
        hasFloorSelection: false,
        isFloorLocked: true,
      }),
      "yellow"
    );

    assert.equal(
      getFloorOrderStatusTone({
        isOfficeConfirmed: true,
        hasFloorSelection: true,
        isFloorLocked: true,
      }),
      "green"
    );
  });

  it("maps Staging ('- เตรียมเบิก') order header statuses to red / yellow / green", () => {
    assert.equal(
      getStagingOrderStatusTone({
        isOfficeConfirmed: false,
        isSentToFloor: false,
        pendingConfirmCount: 0,
      }),
      "red"
    );

    assert.equal(
      getStagingOrderStatusTone({
        isOfficeConfirmed: false,
        isSentToFloor: true,
        pendingConfirmCount: 0,
      }),
      "yellow"
    );

    assert.equal(
      getStagingOrderStatusTone({
        isOfficeConfirmed: false,
        isSentToFloor: false,
        pendingConfirmCount: 2,
      }),
      "yellow"
    );

    assert.equal(
      getStagingOrderStatusTone({
        isOfficeConfirmed: true,
        isSentToFloor: true,
        pendingConfirmCount: 0,
      }),
      "green"
    );
  });

  it("maps confirmed Batch text tone to green (issued), red (unissued), or default", () => {
    assert.equal(
      getConfirmedBatchTextTone({ isConfirmedContext: true, isIssued: true }),
      "green"
    );
    assert.equal(
      getConfirmedBatchTextTone({ isConfirmedContext: true, isIssued: false }),
      "red"
    );
    assert.equal(
      getConfirmedBatchTextTone({ isConfirmedContext: false, isIssued: false }),
      "default"
    );
    assert.equal(
      getConfirmedBatchTextTone({ isConfirmedContext: false, isIssued: true }),
      "default"
    );
  });

  it("returns distinct Light & Dark Tailwind classes for each header tone", () => {
    const green = getOrderHeaderToneClasses("green");
    const yellow = getOrderHeaderToneClasses("yellow");
    const red = getOrderHeaderToneClasses("red");

    assert.match(green.theadBg, /emerald/);
    assert.match(yellow.theadBg, /amber/);
    assert.match(red.theadBg, /rose/);

    assert.match(green.orderNoText, /dark:/);
    assert.match(yellow.orderNoText, /dark:/);
    assert.match(red.orderNoText, /dark:/);
  });
});
