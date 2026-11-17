// The `utils` alias of components.json: the shadcn CLI resolves it when it
// adds a primitive, and finding the `cn` package there, writes primitives that
// import `cn` from the package directly.
export { cn } from "cn"
