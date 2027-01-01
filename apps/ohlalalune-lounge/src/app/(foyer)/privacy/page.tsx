import type { Metadata } from "next";

import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.home.privacy };

const { privacy } = text;

export default function Page() {
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{privacy.title}</h1>
      </header>
      {privacy.sections.map(({ paragraphs, title }) => (
        <section key={title}>
          <h2>{title}</h2>
          {paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
      <section>
        <h2>{privacy.players.title}</h2>
        <p>{privacy.players.explanation}</p>
        <ul>
          {privacy.players.documents.map(({ address, name }) => (
            <li key={address}>
              <a href={address} rel="noreferrer">
                {name}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
