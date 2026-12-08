import type { Metadata } from "next";
import { ServiceLanding } from "@/components/ServiceLanding";
import { getPosts } from "@/lib/content";

export const metadata: Metadata = {
  title: "DJ para eventos y fiestas privadas en Barcelona",
  description: "DJs para fiestas privadas, cumpleaños y eventos de empresa en Barcelona: sonido, iluminación y música a medida. Pide presupuesto sin compromiso.",
};

export default function EventosPage() {
  const posts = getPosts();
  const eventPosts = posts.filter((p) => p.slug.includes("evento"));
  return (
    <ServiceLanding
      page="eventos"
      heroClass="object-[50%_35%] grayscale"
      posts={(eventPosts.length ? eventPosts : posts).slice(0, 2)}
      testimonials={false}
      artistsHeading="Nuestros DJs"
      postsHeading="Ideas para tu evento"
      ctaHeading="¿Hablamos de tu evento?"
      ctaText="Cuéntanos la fecha, el lugar, cuántos seréis y qué música os gusta. Te respondemos con una propuesta a medida."
    />
  );
}
