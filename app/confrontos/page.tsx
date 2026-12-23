import type { Metadata } from "next";
import Confrontations from "./confrontations";

export const metadata: Metadata = { title: "Confrontos | Futebol Competitivo" };

export default function ConfrontationsPage() { return <Confrontations />; }
