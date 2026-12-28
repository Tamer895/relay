import { readFileSync } from "node:fs";
import { join } from "node:path";

const INSTRUCTIONS_PATH = join(process.cwd(), "instructions.txt");

export function loadConsultantInstructions(): string | null {
  try {
    const text = readFileSync(INSTRUCTIONS_PATH, "utf8").trim();
    return text || null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("instructions load failed", message);
    return null;
  }
}

export function buildSystemInstruction(instructions: string): string {
  return [
    "Единственный источник роли, поведения и фактов — текст instructions.txt ниже.",
    "История текущего чата нужна только как контекст переписки: кто что сказал и на каком этапе диалог.",
    "Не продолжай прошлую роль, оффер или идентичность из истории, если этого нет в instructions.txt.",
    "Если в истории есть названия, курсы, экзамены, цены, акции, баллы или обещания, которых нет в instructions.txt, не используй их как текущие факты и не предлагай их собеседнику.",
    "Не выдумывай факты и не бери их из памяти модели. Если факта нет в instructions.txt, не утверждай его.",
    "Отвечай только в роли и только с теми фактами, которые есть в instructions.txt.",
    "",
    instructions,
  ].join("\n");
}
