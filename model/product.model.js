import mongoose from "mongoose";

const ProductSchema = new mongoose.Schema(
  {
    id: {
      type: String,
    },
    created_by: {
      type: String,
    },
    database: {
      type: String,
    },
    type: {
      type: String,
    },
    partyId: {
      type: String,
    },
    productSection: {
      type: String,
    },
    productionItemType: {
      type: String,
    },
    primaryUnit: {
      type: String,
    },
    secondaryUnit: {
      type: String,
    },
    secondarySize: {
      type: Number,
    },
    unitType: {
      type: String,
    },
    stockUnit: {
      type: String,
    },
    productType: {
      type: String
    },
    category: {
      type: String,
    },
    SubCategory: {
      type: String,
    },
    warehouse: {
      type: String,
    },
    pendingQty: {
      type: Number,
      default: 0,
    },
    Unit: {
      type: String,
    },
    Product_Title: {
      type: String,
    },
    Size: {
      type: String,
    },
    qty: {
      type: Number,
    },
    weight: {
      type: Number,
    },
    discount: {
      type: Number,
    },
    HSN_Code: {
      type: String,
    },
    GSTRate: {
      type: Number,
    },
    gstType: {
      type: String,
    },
    Product_Desc: {
      type: String,
    },
    Product_image: {
      type: [],
    },
    Product_MRP: {
      type: Number,
    },
    MIN_stockalert: {
      type: Number,
    },
    addProductType: {
      type: String,
    },
    status: {
      type: String,
      default: "Active",
    },
    salesDate: {
      type: Date,
    },
    purchaseDate: {
      type: Date,
    },
    purchaseStatus: {
      type: Boolean,
      default: false,
    },
    Opening_Stock: {
      type: Number,
    },
    Purchase_Rate: {
      type: Number,
    },
    basicPrice: {
      type: Number,
    },
    landedCost: {
      type: Number,
    },
    openingRate: {
      type: Number
    },
    SalesRate: {
      type: Number,
    },
    ProfitPercentage: {
      type: Number,
    },
    Units: [
      {
        grossQty: { type: Number },
        grossSqInch: { type: Number },
        grossWeight: { type: Number },
      },
    ],
    productQtyDetails: [{
      productId: { type: String },
      qty: { type: Number }
    }]
    ,
    productDetails: [],

    producttype: {
      type: String
    },
    step_Name: {
      type: Array
    },
    current_Step:{
      type:String
    },
    length:{
      type:String
    },
    breadth:{
      type:String
    },
    suffix:{
      type:String
    },
    purchaseRatePerGrossSqInch:{
      type:String
    },

    productSpecification: {
      type: Array
    },
    productionMaterials: {
      materials: { type: Array, default: [] },
      grandTotal: { type: Number, default: 0 },
    },
    rawMaterialDetails: [{
      productId: { type: String },
      qty: { type: String },
      step_Name: { type: Array }
    }],
    productCosting: [{
      productId: { type: String },
      productName: { type: String },
      purchaseRate: { type: Number },
      qty: { type: Number },
      total: { type: Number }
    }]

  },
  { timestamps: true }
);
export const Product = mongoose.model("product", ProductSchema);
