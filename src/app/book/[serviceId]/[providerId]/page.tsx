import { connection } from "next/server";
import BookFlowClient from "./BookFlowClient";


export default async function BookPage() {
  await connection();
  return <BookFlowClient />;
}
