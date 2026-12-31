import { expect, test } from "@playwright/test";

import { pretendPushService, type PretendedDevice } from "../browser/pretendedPhone";
import { openOffice, schedule, slipOf } from "./office";

/** Reads what arrives as a phone would, so the encryption and the proof of the sender are real. */
const PUSH_SERVICE = process.env.PUSH_SERVICE_ADDRESS ?? "http://localhost:42410";
const TITLE = "Đêm nhung đỏ";
const HOUR = 3_600_000;
/** The Director looks for news every half minute. */
const NEWS = { timeout: 45_000 };

test.use({ channel: "chromium" });

interface Message {
  text: { title: string; body: string; path: string };
}

test("a phone hears of a cancelled evening with the lounge closed, until notices are turned off", async ({ browser }) => {
  const device = (await (await fetch(`${PUSH_SERVICE}/devices`, { method: "POST" })).json()) as PretendedDevice & { id: string };
  const messages = async () => {
    const answer = (await (await fetch(`${PUSH_SERVICE}/devices/${device.id}/messages`)).json()) as { messages: Message[] };
    return answer.messages.map(({ text }) => text);
  };
  const [office, guest] = await Promise.all([openOffice(browser), browser.newPage()]);
  await pretendPushService(guest, device);
  const cancel = async (showId: string) => {
    const slip = slipOf(office, showId);
    await slip.getByRole("button", { name: "Hủy đêm diễn" }).click();
    await slip.getByRole("button", { name: /Bấm lần nữa/ }).click({ delay: 600 });
  };
  const scheduleOne = () => schedule(office, { title: TITLE, startsAtMilliseconds: Date.now() + 5 * HOUR });
  const askFor = async (showId: string) => {
    await guest.goto(`/shows/${showId}`);
    await guest.getByRole("button", { name: "Nhắc tôi" }).click();
    await expect(guest.getByRole("button", { name: "Đã hẹn nhắc" })).toBeVisible();
  };

  await test.step("the phone is greeted at once", async () => {
    await guest.goto("/notices");
    await guest.getByRole("button", { name: "Bật trên máy này" }).click();
    await expect(guest.getByText("Máy này sẽ báo khi có tin.")).toBeVisible();
    expect(await messages()).toMatchObject([{ title: "Đã bật thông báo", path: "/notices" }]);
  });

  const [first, second] = [await scheduleOne(), await scheduleOne()];
  await test.step("the notice arrives while no page is open", async () => {
    await askFor(first);
    await askFor(second);
    await guest.goto("about:blank");
    await cancel(first);
    await expect.poll(async () => (await messages()).length, NEWS).toBe(2);
    const news = (await messages())[1];
    expect(news).toMatchObject({ title: `Đêm diễn bị hủy: ${TITLE}`, path: "/" });
    expect(news?.body).toMatch(/lúc \d\d:\d\d/);
  });

  await test.step("a phone that said no hears nothing more, and the site still tells", async () => {
    await guest.goto("/notices");
    await guest.getByRole("button", { name: "Tắt trên máy này" }).click();
    await expect(guest.getByRole("button", { name: "Bật trên máy này" })).toBeVisible();
    await cancel(second);
    await expect
      .poll(async () => {
        await guest.reload();
        return guest.getByRole("main").getByRole("listitem").count();
      }, NEWS)
      .toBe(2);
    expect(await messages()).toHaveLength(2);
  });
});
