import React from "react";
import { createRoot } from "react-dom/client";
import { Workbench } from "./Workbench.js";
import "./task-layout.css";
createRoot(document.getElementById("root")!).render(<Workbench />);
