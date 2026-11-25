import { emptyModel, validateModel } from "./model.js";
import type { Model, Table } from "./model.js";
export function demoModel(): Model {
  const model = emptyModel();
  const definitions = [
    {
      name: "customers",
      label: "客户",
      description: "购买产品的客户主体。合成演示定义，请勿用于业务决策。",
      fields: [
        ["id", "INTEGER", "客户编号"],
        ["name", "TEXT", "客户名称"],
      ],
    },
    {
      name: "orders",
      label: "订单",
      description: "客户每次购买形成的业务订单。金额口径需要业务人员审核。",
      fields: [
        ["id", "INTEGER", "订单编号"],
        ["customer_id", "INTEGER", "关联客户"],
        ["amount", "REAL", "订单金额"],
        ["created_at", "TEXT", "下单时间"],
      ],
    },
  ];
  const tables: Table[] = definitions.map((d) => ({
    id: `demo_table_${d.name}`,
    name: d.name,
    description: d.description,
    type: "base table",
    pk: ["id"],
    columns: d.fields.map(([name, type]) => ({
      id: `demo_col_${d.name}_${name}`,
      name: name || "",
      description: "",
      type: type || "",
      sample_values: [],
      is_nullable: name !== "id",
      is_unique: name === "id",
    })),
  }));
  model.data_layer.databases = [
    {
      id: "demo_database",
      dialect: "sqlite",
      schemas: [
        {
          id: "demo_schema",
          name: "main",
          database_name: "synthetic_sales",
          tables,
        },
      ],
    },
  ];
  model.data_layer.foreign_keys = [
    {
      source_column_id: "demo_col_orders_customer_id",
      target_column_id: "demo_col_customers_id",
    },
  ];
  model.semantic_layer.terms = definitions.map((d) => ({
    id: `demo_term_${d.name}`,
    name: d.label,
    description: d.description,
    represents: [`demo_table_${d.name}`],
    columns_attributes: d.fields.map(([name, , label]) => ({
      id: `demo_attribute_${d.name}_${name}`,
      name: label || "",
      description: "",
      column_id: `demo_col_${d.name}_${name}`,
    })),
  }));
  return validateModel(model);
}
