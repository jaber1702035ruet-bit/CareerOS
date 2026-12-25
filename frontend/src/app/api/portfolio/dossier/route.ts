import { buildPortfolioDossierPdf } from "@/lib/pdf-dossier";
import { loadPortfolioData } from "@/lib/portfolio-loader";

export async function GET() {
  const portfolioData = loadPortfolioData();
  const pdfBytes = buildPortfolioDossierPdf(portfolioData);

  return new Response(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition":
        'attachment; filename="Engineering_Portfolio_Dossier.pdf"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}
