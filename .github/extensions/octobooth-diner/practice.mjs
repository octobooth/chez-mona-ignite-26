import { readFileSync } from "node:fs";

export function practiceDishes(dishes) {
    return dishes.map((dish) => ({
        ...dish,
        ...(dish.practice ? { practice: { ...dish.practice, prompts: dish.practice.prompts.map((prompt, index) => ({ ...prompt, text: exercisePrompt(dish, index) })) } } : {}),
    }));
}

export function exercisePrompt(dish, index) {
    const practice = dish?.practice;
    if (!Number.isInteger(index) || !practice?.prompts[index]) throw new Error("Choose an exercise from the diner catalog.");
    let prompt = practice.prompts[index].text;
    if (practice.includeSource) prompt += `\n\nBundled main.py:\n\`\`\`python\n${readFileSync(new URL("../../../copilot-sdk/main.py", import.meta.url), "utf8")}\n\`\`\``;
    if (practice.includeDipSource) prompt += `\n\nFictional audit-record.mjs:\n\`\`\`javascript\n${readFileSync(new URL("examples/dip/audit-record.mjs", import.meta.url), "utf8")}\n\`\`\``;
    return prompt;
}
