import { validateCatalog } from "@/app/_home/catalog";
import { HomeExperience } from "@/app/_home/home-experience";
import { projects } from "@/lib/projects/data";
import { getArticleSummaries } from "@/lib/writing/content.server";

export default function HomePage() {
  const catalog = {
    projects,
    articles: getArticleSummaries().filter((article) => article.aiIndex),
  };
  validateCatalog(catalog);
  return <HomeExperience catalog={catalog} />;
}
