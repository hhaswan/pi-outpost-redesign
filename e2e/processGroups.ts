import type { Locator } from "@playwright/test";

export async function expandPresentationTools(conversation: Locator): Promise<void> {
  await conversation.getByRole("button", { name: /Process ·/ }).first().waitFor();
  const groups = conversation.getByRole("button", { name: /Process ·/, expanded: false });
  const groupCount = await groups.count();
  for (let index = 0; index < groupCount; index += 1) await groups.first().click();

  const tools = conversation.getByRole("button", { name: /structured_exchange|compare_timelines/, expanded: false });
  const toolCount = await tools.count();
  for (let index = 0; index < toolCount; index += 1) await tools.first().click();
}
