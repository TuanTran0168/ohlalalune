import type { Metadata } from "next";
import Link from "next/link";

import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.home.privacy };

const { privacy } = text;

export default function Page() {
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{privacy.title}</h1>
        <p>
          <Link className="wayBack" href="/">
            {text.siteName}
          </Link>
        </p>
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
        <h2>{privacy.youTube.title}</h2>
        <p>{privacy.youTube.explanation}</p>
        <ul>
          <li>
            <a href="https://www.youtube.com/t/terms" rel="noreferrer">
              {privacy.youTube.terms}
            </a>
          </li>
          <li>
            <a href="https://policies.google.com/privacy" rel="noreferrer">
              {privacy.youTube.policy}
            </a>
          </li>
        </ul>
      </section>
    </main>
  );
}
