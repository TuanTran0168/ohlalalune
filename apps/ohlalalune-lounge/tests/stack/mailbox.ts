/** Mailpit, which takes every letter of the local stack and sends none. */
const MAILBOX = process.env.MAILBOX_ADDRESS ?? "http://localhost:42025";

interface Letter {
  ID: string;
  Subject: string;
}

export async function lettersTo(address: string): Promise<Letter[]> {
  const answer = await fetch(`${MAILBOX}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`);
  return ((await answer.json()) as { messages: Letter[] }).messages;
}

export async function readLetter({ ID }: Letter): Promise<string> {
  const answer = await fetch(`${MAILBOX}/api/v1/message/${ID}`);
  return ((await answer.json()) as { Text: string }).Text;
}
