import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon.js";
import { product } from "./product.js";
import content from "./help-content.json";
type Section = "guides" | "about" | "licenses";
export function AboutPanel({
  version,
  onClose,
  runtime,
}: {
  version: string;
  runtime: string;
  onClose: () => void;
}) {
  const [section, setSection] = useState<Section>("guides");
  const [guide, setGuide] = useState(0),
    [license, setLicense] = useState(0);
  const dialog = useRef<HTMLElement>(null),
    close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    close.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop">
      <section
        ref={dialog}
        className="modal about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
          if (e.key === "Tab") {
            const nodes = Array.from(
              dialog.current?.querySelectorAll<HTMLElement>(
                'button:not(:disabled), select, [tabindex="0"]',
              ) ?? [],
            );
            const first = nodes[0],
              last = nodes[nodes.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <header>
          <h2 id="about-title">
            <Icon name="book" /> 使用指南与关于
          </h2>
          <button ref={close} onClick={onClose} aria-label="关闭使用指南">
            <Icon name="close" />
          </button>
        </header>
        <div className="about-tabs" role="tablist" aria-label="帮助分类">
          {(
            [
              { id: "guides", label: "使用指南", icon: "book" },
              { id: "about", label: "关于软件", icon: "info" },
              { id: "licenses", label: "第三方许可", icon: "shield" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={section === t.id}
              className={section === t.id ? "active" : ""}
              onClick={() => setSection(t.id)}
            >
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </div>
        <div className="about-body" role="tabpanel">
          {section === "about" ? (
            <article className="product-about">
              <div className="product-wordmark">
                <Icon name="project" />
                <div>
                  <h1>{product.name}</h1>
                  <p>{product.englishName}</p>
                </div>
              </div>
              <span className="release-badge">{version} · 开发版</span>
              <p>
                发布目标：Windows x64 完整离线包 · 实际运行：{runtime}。<br />
                本地优先的结构与语义建模工作台。基础环境随包，安装后无需另装开发工具。默认内置本地CPU模型，在线服务由您选择；推理前明确确认范围。
              </p>
              <p>{product.copyright}</p>
              <p>
                独立桌面封装，非 NVIDIA 官方产品。基于 Apache-2.0 开源项目
                NVIDIA/auto-ontology；字体图标 Codicons © Microsoft
                Corporation，CC-BY-4.0，字体未修改。完整原文见“第三方许可”。
              </p>
              <p className="about-boundary">
                <Icon name="warning" /> 未签名开发版；Windows
                原生、真实在线服务、生产业务质量与完整上游流水线尚未验收。不代表企业正式上线或合规认证。
              </p>
            </article>
          ) : (
            <>
              <label className="help-selector">
                {section === "guides" ? "选择指南" : "选择许可证 / 署名"}
                <select
                  value={section === "guides" ? guide : license}
                  onChange={(e) =>
                    section === "guides"
                      ? setGuide(Number(e.target.value))
                      : setLicense(Number(e.target.value))
                  }
                >
                  {(section === "guides"
                    ? content.guides
                    : content.licenses
                  ).map((item, i) => (
                    <option key={item.name} value={i}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              {section === "guides" ? (
                <article className="readable-guide">
                  {content.guides[guide]?.text.split(/\n\n+/).map((block, i) =>
                    block.startsWith("#") ? (
                      <div key={i}>
                        {block.split("\n").map((line, j) => (
                          <h3 key={j}>{line.replace(/^#+\s*/, "")}</h3>
                        ))}
                      </div>
                    ) : block.startsWith("- ") ? (
                      <ul key={i}>
                        {block.split("\n").map((line, j) => (
                          <li key={j}>{line.replace(/^- /, "")}</li>
                        ))}
                      </ul>
                    ) : (
                      <p key={i}>{block}</p>
                    ),
                  )}
                </article>
              ) : (
                <pre className="license-text" tabIndex={0}>
                  {content.licenses[license]?.text}
                </pre>
              )}
            </>
          )}
        </div>
        <footer>
          <span>离线随包文档 · 无在线字体或帮助请求</span>
          <button onClick={onClose}>返回工作台</button>
        </footer>
      </section>
    </div>
  );
}
