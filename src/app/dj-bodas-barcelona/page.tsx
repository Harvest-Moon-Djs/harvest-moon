import type { Metadata } from "next";
import { ServiceLanding } from "@/components/ServiceLanding";
import { getPosts } from "@/lib/content";

export const metadata: Metadata = {
  title: "DJ para bodas en Barcelona",
  description: "DJs para bodas en Barcelona y Cataluña: sonido, iluminación y una pista llena hasta el final. Música a vuestro gusto. Pide presupuesto sin compromiso.",
};

export default function BodasPage() {
  return (
    <ServiceLanding
      page="bodas"
      heroClass="object-[50%_75%] grayscale"
      posts={getPosts().slice(0, 2)}
      testimonials
      artistsHeading="Nuestros DJs de bodas"
      postsHeading="Ideas para tu boda"
      ctaHeading="¿Hablamos de tu boda?"
      ctaText="Cuéntanos la fecha, el lugar y la música que os gusta. Te respondemos con una propuesta a medida."
    />
  );
}
