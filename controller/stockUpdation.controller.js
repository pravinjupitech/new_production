import moment from "moment";
import { StockUpdation } from "../model/stockUpdation.model.js";
import { User } from "../model/user.model.js";
import { Stock } from "../model/stock.js";
import { CreateOrder } from "../model/createOrder.model.js";
import { Warehouse } from "../model/warehouse.model.js";
import { Product } from "../model/product.model.js";
import { Customer } from "../model/customer.model.js";
import { ClosingStock } from "../model/closingStock.model.js";
import { warehouseNo } from "../service/invoice.js";
import { PurchaseOrder } from "../model/purchaseOrder.model.js";
import { RowProduct } from "../model/rowProduct.model.js";
import { StartProduction } from "../model/startProduction.model.js";

export const viewInWardStockToWarehouse = async (req, res, next) => {
  try {
    const stock = await StockUpdation.find({
      warehouseToId: req.params.id,
      transferStatus: "InProcess",
    })
      .populate({ path: "productItems.productId", model: "product" })
      .populate({ path: "warehouseFromId", model: "warehouse" })
      .populate({ path: "warehouseToId", model: "warehouse" })
      .exec();
    if (!stock || stock.length === 0) {
      return res
        .status(404)
        .json({ message: "No warehouse found", status: false });
    }
    return res.status(200).json({ Warehouse: stock, status: true });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ error: err, status: false });
  }
};

export const viewOutWardStockToWarehouse = async (req, res, next) => {
  try {
    const stock = await StockUpdation.find({
      warehouseFromId: req.params.id,
      transferStatus: "InProcess",
    })
      .populate({ path: "productItems.productId", model: "product" })
      .populate({ path: "warehouseToId", model: "warehouse" })
      .populate({ path: "warehouseFromId", model: "warehouse" })
      .exec();
    if (!stock || stock.length === 0) {
      return res
        .status(404)
        .json({ message: "No warehouse found", status: false });
    }
    return res.status(200).json({ Warehouse: stock, status: true });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ error: err, status: false });
  }
};

export const stockTransferToWarehouse = async (req, res) => {
  try {
    const {
      created_by,
      warehouseFromId,
      warehouseToId,
      stockTransferDate,
      stockTransferTime,
      productItems = [],
      grandTotal,
      transferStatus,
      InwardStatus,
      database,
      financeYear,
      OutwardStatus
    } = req.body;

    if (!warehouseFromId || !warehouseToId || !productItems.length) {
      return res.status(400).json({
        message: "Missing required fields",
        status: false
      });
    }

    const [warehouseFrom, warehouseTo] = await Promise.all([
      Warehouse.findById(warehouseFromId),
      Warehouse.findById(warehouseToId)
    ]);

    if (!warehouseFrom) {
      return res.status(400).json({
        message: "Warehouse From Not Found",
        status: false
      });
    }

    if (!warehouseTo) {
      return res.status(400).json({
        message: "Warehouse To Not Found",
        status: false
      });
    }

    // const warehouseno = await warehouseNo(warehouseFrom.database);
    // console.log("warehouseNo",warehouseno);

    // warehouseFrom.warehouseNo = `${warehouseFrom.id}${warehouseno}`;

    for (const item of productItems) {
      const {
        fromProductId,
        toProductId,
        transferQty,
        totalPrice,
        price,
        primaryUnit
      } = item;

      const fromProduct = warehouseFrom.productItems.find(
        p => p.productId?.toString() === fromProductId?.toString()
      );

      if (!fromProduct) {
        return res.status(400).json({
          error: "Product not found in source warehouse"
        });
      }

      if (fromProduct.currentStock < transferQty) {
        return res.status(400).json({
          error: "Insufficient stock"
        });
      }

      /** Update main product (FROM) */
      const fromMainProduct = await Product.findById(fromProductId);
      if (fromMainProduct) {
        fromMainProduct.qty -= transferQty;
        await fromMainProduct.save();
      }

      /** Update source warehouse stock */
      fromProduct.currentStock -= transferQty;
      fromProduct.pendingStock += transferQty;
      if(fromProduct.totalPrice){
        fromProduct.totalPrice -= totalPrice;
      }

      /** Handle destination warehouse product */
      let toProduct = warehouseTo.productItems.find(
        p => p.productId?.toString() === toProductId?.toString()
      );

      /** Update main product (TO) */
      const toMainProduct = await Product.findById(toProductId);
      if (toMainProduct) {
        toMainProduct.qty += transferQty;
        await toMainProduct.save();
      }

      if (toProduct) {
        toProduct.currentStock += transferQty;
        if (toProduct?.price && toProduct?.totalPrice) {          
          toProduct.totalPrice += totalPrice;
          toProduct.price = price;
        }

      } else {
        warehouseTo.productItems.push({
          toProductId: toProductId,
          fromProductId:fromProductId,
          currentStock: transferQty,
          pendingStock: 0,
          price,
          totalPrice,
          primaryUnit
        });
      }
    }

    warehouseFrom.markModified("productItems");
    warehouseTo.markModified("productItems");

    await Promise.all([
      warehouseFrom.save(),
      warehouseTo.save()
    ]);

    const stockTransfer = new StockUpdation({
      created_by,
      warehouseFromId,
      warehouseToId,
      stockTransferDate,
      stockTransferTime,
      productItems,
      grandTotal,
      transferStatus,
      InwardStatus,
      OutwardStatus,
      database,
      financeYear,
      warehouseNo: warehouseFrom.warehouseNo
    });

    await stockTransfer.save();

    return res.status(201).json({
      message: "Stock transferred successfully",
      status: true
    });

  } catch (error) {
    console.error("Stock Transfer Error:", error);
    return res.status(500).json({
      error: "Internal Server Error",
      status: false
    });
  }
};

export const deleteStockTransfer = async (req, res) => {
  try {
    const { id } = req.params;

    const stockTransfer = await StockUpdation.findById(id);

    if (!stockTransfer) {
      return res.status(404).json({
        message: "Stock Transfer not found",
        status: false
      });
    }

    const {
      warehouseFromId,
      warehouseToId,
      productItems = []
    } = stockTransfer;

    const [warehouseFrom, warehouseTo] = await Promise.all([
      Warehouse.findById(warehouseFromId),
      Warehouse.findById(warehouseToId)
    ]);

    if (!warehouseFrom || !warehouseTo) {
      return res.status(400).json({
        message: "Warehouse not found",
        status: false
      });
    }

    for (const item of productItems) {
      const {
        fromProductId,
        toProductId,
        transferQty,
        totalPrice
      } = item;

      /** SOURCE WAREHOUSE PRODUCT */
      const fromProduct = warehouseFrom.productItems.find(
        p => p.productId?.toString() === fromProductId?.toString()
      );

      /** DESTINATION WAREHOUSE PRODUCT */
      const toProduct = warehouseTo.productItems.find(
        p => p.productId?.toString() === toProductId?.toString()
      );

      /** VALIDATION */
      if (!toProduct || toProduct.currentStock < transferQty) {
        return res.status(400).json({
          message: "Insufficient stock in destination warehouse",
          status: false
        });
      }

      /** REVERT MAIN PRODUCT STOCK */
      const fromMainProduct = await Product.findById(fromProductId);
      if (fromMainProduct) {
        fromMainProduct.qty += transferQty;
        await fromMainProduct.save();
      }

      const toMainProduct = await Product.findById(toProductId);
      if (toMainProduct) {
        toMainProduct.qty -= transferQty;
        await toMainProduct.save();
      }

      /** REVERT SOURCE WAREHOUSE */
      if (fromProduct) {
        fromProduct.currentStock += transferQty;

        if (fromProduct.pendingStock >= transferQty) {
          fromProduct.pendingStock -= transferQty;
        }

        if (fromProduct.totalPrice) {
          fromProduct.totalPrice += totalPrice;
        }
      }

      /** REVERT DESTINATION WAREHOUSE */
      toProduct.currentStock -= transferQty;

      if (toProduct.totalPrice) {
        toProduct.totalPrice -= totalPrice;
      }

      /** OPTIONAL:
       * REMOVE PRODUCT IF STOCK BECOMES ZERO
       */
      if (
        toProduct.currentStock <= 0 &&
        toProduct.pendingStock <= 0
      ) {
        warehouseTo.productItems = warehouseTo.productItems.filter(
          p => p.productId?.toString() !== toProductId?.toString()
        );
      }
    }

    warehouseFrom.markModified("productItems");
    warehouseTo.markModified("productItems");

    await Promise.all([
      warehouseFrom.save(),
      warehouseTo.save()
    ]);

    /** DELETE STOCK TRANSFER ENTRY */
    await StockUpdation.findByIdAndDelete(id);

    return res.status(200).json({
      message: "Stock Transfer deleted and reverted successfully",
      status: true
    });

  } catch (error) {
    console.error("Delete Stock Transfer Error:", error);

    return res.status(500).json({
      message: "Internal Server Error",
      status: false
    });
  }
};

// export const stockTransferToWarehouse = async (req, res) => {
//   try {
//     const warehousefrom = await Warehouse.findOne({
//       _id: req.body.warehouseFromId,
//     });
//     if (!warehousefrom) {
//       return res
//         .status(400)
//         .json({ message: "Warehouse From Not Found", status: false });
//     }
//     const warehouseno = await warehouseNo(warehousefrom.database);
//     warehousefrom.warehouseNo = warehousefrom.id + warehouseno;
//     const {
//       warehouseToId,
//       warehouseFromId,
//       stockTransferDate,
//       productItems,
//       grandTotal,
//       transferStatus,
//       created_by,
//       InwardStatus,
//       OutwardStatus,
//     } = req.body;
//     for (const item of productItems) {
//       const sourceMainProduct = await Warehouse.findOne({
//         _id: warehouseFromId,
//         "productItems.rawProductId": item.productId,
//       });
//       // console.log("sourceMainProduct", sourceMainProduct);
//       const sourceRawProduct = await Warehouse.findOne({
//         _id: warehouseFromId,
//         "productItems.productId": item.productId,
//       });
//       // console.log("sourceRawProduct", sourceRawProduct);
//       const sourceProduct = sourceMainProduct || sourceRawProduct;
//       // console.log("sourceproduct", sourceProduct);
//       if (sourceProduct) {
//         const sourceRawProductItem = sourceProduct.productItems.find(
//           (pItem) => pItem.rawProductId === item.productId
//         );

//         const sourceMainProductItem = sourceProduct.productItems.find(
//           (pItem) => pItem.productId === item.productId
//         );
//         const sourceProductItem = sourceMainProductItem || sourceRawProductItem;
//         if (sourceProductItem) {
//           item.rawProductId = sourceRawProductItem
//             ? sourceRawProductItem.rawProductId
//             : null;
//           item.productId = sourceMainProductItem
//             ? sourceMainProductItem.productId
//             : null;
//           sourceProductItem.price = item.price;
//           // sourceProductItem.currentStock -= item.transferQty;
//           sourceProductItem.pendingStock += item.transferQty;
//           // sourceProductItem.totalPrice -= item.totalPrice; //comment data for rawProduct
//           sourceProduct.markModified("productItems");
//           await sourceProduct.save();

//           // const destinationProduct = await Warehouse.findOne({
//           //     _id: warehouseToId,
//           //     'productItems.productId': item.productId,
//           // });
//           // if (destinationProduct) {
//           //     const destinationProductItem = destinationProduct.productItems.find((pItem) => pItem.productId.toString() === item.productId.toString());
//           //     destinationProductItem.price = item.price;
//           //     destinationProductItem.currentStock += (item.transferQty);
//           //     destinationProductItem.totalPrice += item.totalPrice;
//           //     await destinationProduct.save();
//           // } else {
//           //     await Warehouse.updateOne({ _id: warehouseToId }, { $push: { productItems: item } }, { upsert: true });
//           // }
//         } else {
//           return res.status(400).json({
//             error:
//               "Insufficient quantity in the source warehouse or product not found",
//           });
//         }
//       } else {
//         return res
//           .status(400)
//           .json({ error: "Product not found in the source warehouse" });
//       }
//     }
//     const stockTransfer = new StockUpdation({
//       created_by,
//       warehouseToId,
//       warehouseFromId,
//       stockTransferDate,
//       productItems,
//       grandTotal,
//       transferStatus,
//       InwardStatus,
//       OutwardStatus,
//       database: warehousefrom.database,
//       warehouseNo: warehousefrom.warehouseNo,
//     });
//     await stockTransfer.save();
//     await warehousefrom.save();
//     return res
//       .status(201)
//       .json({ message: "Stock transfer successfull", status: true });
//   } catch (error) {
//     console.error(error);
//     res.status(500).json({ error: "Internal Server Error", status: false });
//   }
// };



export const financeYearWiseReport1 = async (req, res) => {
  try {
    const { database, financeYear } = req.params;

    const [
      stockUpdation,
      products,
      productionSteps,
    ] = await Promise.all([
      StockUpdation.find({
        database,
        financeYear,
        status: { $ne: "Deactive" },
      }).populate([
        {
          path: "productItems.toProductId",
          model: "product",
        },
        {
          path: "productItems.fromProductId",
          model: "product",
        },
      ]),

      // Only active products of this database
      Product.find({
        database,
        status: "Active",
      }),

      StartProduction.find({
        database,
        financeYear,
      }),
    ]);

    const productMap = {};
    const productIdMap = {};

    const createProductEntry = (productId) => ({
      productId,

      Product_Title: "",
      HSN_Code: "",
      category: "",

      oQty: 0,
      openingRate: 0,
      openingTotal: 0,

      iQty: 0,
      inwardTotal: 0,

      outwardQty: 0,

      closingQty: 0,
      closingRate: 0,
      closingTotal: 0,
    });

    // ==========================================
    // PRODUCT MASTER
    // Only active products from requested database
    // ==========================================

    for (const product of products) {
      const productId = product._id.toString();

      productIdMap[productId] = product;

      productMap[productId] = createProductEntry(productId);

      const entry = productMap[productId];

      entry.Product_Title = product.Product_Title || "";
      entry.category = product.category || "";
      entry.HSN_Code = product.HSN_Code || "";

      entry.oQty = Number(product.Opening_Stock) || 0;

      entry.openingRate = Number(product.openingRate) || 0;

      entry.openingTotal = entry.oQty * entry.openingRate;
    }

    // ==========================================
    // STOCK TRANSFER
    // ==========================================

    for (const stock of stockUpdation) {
      for (const item of stock.productItems || []) {
        const qty = Number(item.transferQty) || 0;
        const price = Number(item.price) || 0;

        // ======================================
        // INWARD
        // ======================================

        if (item.toProductId?._id) {
          const productId = item.toProductId._id.toString();

          // Do not add products outside active product master
          const entry = productMap[productId];

          if (entry) {
            entry.iQty += qty;
            entry.inwardTotal += qty * price;
          }
        }

        // ======================================
        // OUTWARD
        // ======================================

        if (item.fromProductId?._id) {
          const productId = item.fromProductId._id.toString();

          // Do not add products outside active product master
          const entry = productMap[productId];

          if (entry) {
            entry.outwardQty += qty;
          }
        }
      }
    }

    // ==========================================
    // START PRODUCTION
    // ==========================================

    for (const production of productionSteps) {
      for (const detail of production.product_details || []) {

        // ======================================
        // RAW MATERIAL
        // OUTWARD
        // ======================================

        const rawProductId = detail.rProduct_name?.toString();

        const rawProduct = productIdMap[rawProductId];

        if (rawProduct) {
          const productId = rawProduct._id.toString();

          const totalQty = (
            detail.rProduct_name_Units || []
          ).reduce((sum, unit) => {
            return sum + (Number(unit.grossQty) || 0);
          }, 0);

          const entry = productMap[productId];

          if (entry) {
            entry.outwardQty += totalQty;
          }
        }

        // ======================================
        // FINISHED PRODUCT
        // INWARD
        // ======================================

        for (const finalProduct of detail.finalProductDetails || []) {
          const finalProductId =
            finalProduct.fProduct_name?.toString();

          const product = productIdMap[finalProductId];

          if (!product) continue;

          const productId = product._id.toString();

          const totalQty = (
            finalProduct.fProduct_name_Units || []
          ).reduce((sum, unit) => {
            return sum + (Number(unit.grossQty) || 0);
          }, 0);

          const entry = productMap[productId];

          if (entry) {
            entry.iQty += totalQty;
          }
        }

        // ======================================
        // WASTAGE PRODUCT
        // INWARD
        // ======================================

        for (const wastageProduct of detail.wastageProductDetails || []) {
          const wastageProductId =
            wastageProduct.wProduct_name?.toString();

          const product = productIdMap[wastageProductId];

          if (!product) continue;

          const productId = product._id.toString();

          const totalQty = (
            wastageProduct.wProduct_name_Units || []
          ).reduce((sum, unit) => {
            return sum + (Number(unit.grossQty) || 0);
          }, 0);

          const entry = productMap[productId];

          if (entry) {
            entry.iQty += totalQty;
          }
        }
      }
    }

    // ==========================================
    // CLOSING STOCK
    // ==========================================

    for (const productId in productMap) {
      const entry = productMap[productId];

      entry.closingQty =
        entry.oQty +
        entry.iQty -
        entry.outwardQty;

      const totalQty = entry.oQty + entry.iQty;

      entry.closingRate =
        totalQty > 0
          ? (
              entry.openingTotal +
              entry.inwardTotal
            ) / totalQty
          : 0;

      entry.closingTotal =
        entry.closingQty * entry.closingRate;
    }

    // ==========================================
    // STOCK REPORT
    // ==========================================

    const stockReport = Object.values(productMap);

    // ==========================================
    // TOTAL SUMMARY
    // ==========================================

    const totalSummary = stockReport.reduce(
      (acc, item) => {
        acc.oQty += Number(item.oQty) || 0;

        acc.iQty += Number(item.iQty) || 0;

        acc.outwardQty += Number(item.outwardQty) || 0;

        acc.closingQty += Number(item.closingQty) || 0;

        acc.closingTotal += Number(item.closingTotal) || 0;

        return acc;
      },
      {
        Product_Title: "Total",
        oQty: 0,
        iQty: 0,
        outwardQty: 0,
        closingQty: 0,
        closingTotal: 0,
      }
    );

    // ==========================================
    // SUCCESS RESPONSE
    // ==========================================

    return res.status(200).json({
      status: true,
      message: "Stock report generated successfully",
      data: stockReport,
      totalSummary,
    });

  } catch (error) {
    console.error("Finance Year Wise Report Error:", error);

    return res.status(500).json({
      status: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

export const financeYearWiseReport = async (req, res) => {
    try {
        const { database, financeYear } = req.params;

        if (!database || !financeYear) {
            return res.status(400).json({
                status: false,
                message: "Database and financeYear are required"
            });
        }

        // Financial year format: 2026-2027
        const [startYear, endYear] = financeYear.split("-").map(Number);

        if (!startYear || !endYear || endYear !== startYear + 1) {
            return res.status(400).json({
                status: false,
                message: "Invalid financial year format. Use YYYY-YYYY"
            });
        }

        // Financial year: 1 April to 31 March
        const financialYearStart = new Date(startYear, 3, 1);
        const financialYearEnd = new Date(endYear, 3, 1);

        const [
            stockUpdations,
            products,
            productions,
            purchaseOrders,
            salesOrders
        ] = await Promise.all([
            StockUpdation.find({
                database,
                financeYear,
                status: { $ne: "Deactive" }
            }).populate([
                { path: "productItems.toProductId", model: "product" },
                { path: "productItems.fromProductId", model: "product" }
            ]),

            Product.find({
                database,
                status: "Active"
            }),

            StartProduction.find({
                database,
                financeYear,
                status: { $ne: "Deactive" }
            }),

            PurchaseOrder.find({
                database,
                // date: {
                //     $gte: financialYearStart,
                //     $lt: financialYearEnd
                // },
                status: { $ne: "Deactive" }
            }),

            CreateOrder.find({
                database,
                // date: {
                //     $gte: financialYearStart,
                //     $lt: financialYearEnd
                // },
                status: { $ne: "Deactive" }
            })
        ]);

        const toNumber = (value) => {
            const number = Number(value);
            return Number.isFinite(number) ? number : 0;
        };

        const getId = (value) => {
            if (!value) return null;
            return String(value._id || value);
        };

        const getProductQty = (units = []) => {
            return units.reduce((total, unit) => {
                return total + toNumber(unit?.grossQty);
            }, 0);
        };

        // Create report only from active products.
        const productMap = new Map();

        products.forEach((product) => {
            const productId = String(product._id);

            const openingQty = toNumber(
                product.Opening_Stock
            );

            const openingRate = toNumber(
                product.openingRate
            );

            productMap.set(productId, {
                productId,
                Product_Title: product.Product_Title,
                HSN_Code: product.HSN_Code,
                category: product.category,

                oQty: openingQty,
                openingRate,
                openingTotal: openingQty * openingRate,

                iQty: 0,
                inwardTotal: 0,

                outwardQty: 0,

                closingQty: 0,
                closingRate: 0,
                closingTotal: 0
            });
        });

        // Helper: add inward stock.
        const addInward = (productId, qty, rate = 0) => {
            const id = getId(productId);
            const report = productMap.get(id);

            if (!report) return;

            const quantity = toNumber(qty);
            const price = toNumber(rate);

            if (quantity <= 0) return;

            report.iQty += quantity;
            report.inwardTotal += quantity * price;
        };

        // Helper: add outward stock.
        const addOutward = (productId, qty) => {
            const id = getId(productId);
            const report = productMap.get(id);

            if (!report) return;

            const quantity = toNumber(qty);

            if (quantity <= 0) return;

            report.outwardQty += quantity;
        };

        // ------------------------------------------------
        // 1. STOCK UPDATION
        // ------------------------------------------------

        stockUpdations.forEach((stock) => {
            (stock.productItems || []).forEach((item) => {
                const transferQty = toNumber(item.transferQty);
                const rate = toNumber(item.price);

                // Stock received into destination product.
                if (item.toProductId) {
                    addInward(
                        item.toProductId,
                        transferQty,
                        rate
                    );
                }

                // Stock sent from source product.
                if (item.fromProductId) {
                    addOutward(
                        item.fromProductId,
                        transferQty
                    );
                }
            });
        });

        // ------------------------------------------------
        // 2. START PRODUCTION
        // ------------------------------------------------

        productions.forEach((production) => {
            // Raw material consumed: outward.
            const rawQty = getProductQty(
                production.rProduct_name_Units || []
            );

            addOutward(
                production.rProduct_name,
                rawQty
            );

            // Finished products produced: inward.
            (production.finalProductDetails || []).forEach((item) => {
                const finalQty = getProductQty(
                    item.fProduct_name_Units || []
                );

                addInward(
                    item.fProduct_name,
                    finalQty,
                    0
                );
            });

            // Wastage products produced: inward.
            (production.wastageProductDetails || []).forEach((item) => {
                const wastageQty = getProductQty(
                    item.wProduct_name_Units || []
                );

                addInward(
                    item.wProduct_name,
                    wastageQty,
                    0
                );
            });
        });

        // ------------------------------------------------
        // 3. PURCHASE ORDERS: INWARD STOCK
        // ------------------------------------------------

        purchaseOrders.forEach((purchase) => {
            (purchase.orderItems || []).forEach((item) => {
                /*
                 * ReceiveQty is a String in your schema.
                 * If it is empty, this code falls back to ordered qty.
                 *
                 * DamageQty is subtracted from the received quantity.
                 */
                const receivedQty =
                    item.ReceiveQty !== undefined &&
                    item.ReceiveQty !== null &&
                    item.ReceiveQty !== ""
                        ? toNumber(item.ReceiveQty)
                        : toNumber(item.qty);

                const damageQty = toNumber(item.DamageQty);

                const finalReceivedQty = Math.max(
                    0,
                    receivedQty - damageQty
                );

                // Use landedCost first for purchase valuation.
                const purchaseRate =
                    toNumber(item.landedCost) ||
                    toNumber(item.basicPrice) ||
                    toNumber(item.price);

                addInward(
                    item.productId,
                    finalReceivedQty,
                    purchaseRate
                );
            });
        });

        // ------------------------------------------------
        // 4. SALES ORDERS: OUTWARD STOCK
        // ------------------------------------------------

        salesOrders.forEach((sale) => {
            (sale.orderItems || []).forEach((item) => {
                const soldQty = toNumber(item.qty);

                addOutward(
                    item.productId,
                    soldQty
                );
            });
        });

        // ------------------------------------------------
        // 5. FINAL CLOSING STOCK CALCULATION
        // ------------------------------------------------

        const stockReport = Array.from(productMap.values()).map(
            (item) => {
                const availableQty = item.oQty + item.iQty;

                item.closingQty =
                    availableQty - item.outwardQty;

                // Weighted average rate.
                item.closingRate =
                    availableQty > 0
                        ? (
                            item.openingTotal + item.inwardTotal
                        ) / availableQty
                        : 0;

                item.closingTotal =
                    item.closingQty * item.closingRate;

                return item;
            }
        );

        // ------------------------------------------------
        // 6. TOTAL SUMMARY
        // ------------------------------------------------

        const totalSummary = stockReport.reduce(
            (total, item) => {
                total.oQty += item.oQty;
                total.openingTotal += item.openingTotal;

                total.iQty += item.iQty;
                total.inwardTotal += item.inwardTotal;

                total.outwardQty += item.outwardQty;

                total.closingQty += item.closingQty;
                total.closingTotal += item.closingTotal;

                return total;
            },
            {
                oQty: 0,
                openingTotal: 0,
                iQty: 0,
                inwardTotal: 0,
                outwardQty: 0,
                closingQty: 0,
                closingTotal: 0
            }
        );

        return res.status(200).json({
            status: true,
            message: "Financial year stock report generated successfully",
            data: stockReport,
            totalSummary
        });

    } catch (error) {
        console.error("financeYearWiseReport error:", error);

        return res.status(500).json({
            status: false,
            message: "Failed to generate financial year stock report",
            error: error.message
        });
    }
};



// export const financeYearWiseReport = async (req, res) => {
//   try {
//     const { database,financeYear } = req.params;


//     const [stockUpdation, products,productionSteps] =
//       await Promise.all([

//         StockUpdation.find({
//           database,
//           financeYear,
//           status: { $ne: "Deactive" },
//         }).populate([
//           {
//             path: "productItems.toProductId",
//             model: "product",
//           },
//           {
//             path: "productItems.fromProductId",
//             model: "product",
//           },
//         ]),

//         Product.find({
//           database,
//           status: "Active",
//         }),

//         StartProduction.find({database,financeYear})
//       ]);

//     const productMap = {};

  
//     const createProductEntry = (
//       productId
//     ) => ({
//       productId,

//       Product_Title: "",
//       HSN_Code:"",

//       oQty: 0,
//       openingRate: 0,
//       openingTotal: 0,

//       iQty: 0,
//       inwardTotal: 0,

//       outwardQty: 0,

//       closingQty: 0,
//       closingRate: 0,
//       closingTotal: 0,
//     });

//     for (const product of products) {

//       const productId =
//         product._id.toString();

//       if (!productMap[productId]) {
//         productMap[productId] =
//           createProductEntry(productId);
//       }

//       const entry = productMap[productId];

//       entry.Product_Title =
//         product.Product_Title || "";
//       entry.HSN_Code =
//         product.HSN_Code || "";

//       entry.oQty =
//         Number(product.Opening_Stock) || 0;

//       entry.openingRate =
//         Number(product.openingRate) || 0;

//       entry.openingTotal =
//         entry.oQty * entry.openingRate;
//     }

//     for (const stock of stockUpdation) {

//       for (const item of stock.productItems) {

//         const qty =
//           Number(item.transferQty) || 0;

//         const price =
//           Number(item.price) || 0;


//         if (item.toProductId) {

//           const toProductId =
//             item.toProductId._id.toString();

//           if (!productMap[toProductId]) {

//             productMap[toProductId] =
//               createProductEntry(
//                 toProductId
//               );
//           }

//           const inwardEntry =
//             productMap[toProductId];

//           inwardEntry.Product_Title =
//             item.toProductId
//               ?.Product_Title || "";
//           inwardEntry.HSN_Code =
//             item.toProductId
//               ?.HSN_Code || "";

//           inwardEntry.iQty += qty;

//           inwardEntry.inwardTotal +=
//             qty * price;
//         }

//         if (item.fromProductId) {

//           const fromProductId =
//             item.fromProductId._id.toString();

//           if (!productMap[fromProductId]) {

//             productMap[fromProductId] =
//               createProductEntry(
//                 fromProductId
//               );
//           }

//           const outwardEntry =
//             productMap[fromProductId];

//           outwardEntry.Product_Title =
//             item.fromProductId
//               ?.Product_Title || "";
//           outwardEntry.HSN_Code =
//             item.fromProductId
//               ?.HSN_Code || "";

//           outwardEntry.outwardQty +=
//             qty;
//         }
//       }
//     }


//     for (const productId in productMap) {

//       const entry = productMap[productId];

//       entry.closingQty =
//         entry.oQty +
//         entry.iQty -
//         entry.outwardQty;

//       const totalQty =
//         entry.oQty +
//         entry.iQty;

//       entry.closingRate =
//         totalQty > 0
//           ? (
//               entry.openingTotal +
//               entry.inwardTotal
//             ) / totalQty
//           : 0;

//       entry.closingTotal =
//         entry.closingQty *
//         entry.closingRate;
//     }

//     const stockReport =
//       Object.values(productMap);

  
//     const totalSummary =
//       stockReport.reduce(
//         (acc, item) => {

//           acc.Product_Title = "Total";

//           acc.oQty +=
//             item.oQty || 0;

//           acc.iQty +=
//             item.iQty || 0;

//           acc.outwardQty +=
//             item.outwardQty || 0;

//           acc.closingQty +=
//             item.closingQty || 0;

//           acc.closingTotal +=
//             item.closingTotal || 0;

//           return acc;
//         },
//         {
//           Product_Title: "Total",
//           oQty: 0,
//           iQty: 0,
//           outwardQty: 0,
//           closingQty: 0,
//           closingTotal: 0,
//         }
//       );

//     return res.status(200).json({
//       status: true,
//       message:
//         "Stock report generated successfully",

//       data: stockReport,

//       totalSummary,
//     });

//   } catch (error) {

//     console.error(error);

//     return res.status(500).json({
//       status: false,
//       message: "Internal Server Error",
//       error: error.message,
//     });
//   }
// };



export const viewStock = async (req, res) => {
  try {
    const {database,financeYear} = req.params;

    const warehouse = await StockUpdation.find({ database: database,financeYear:financeYear })
      .sort({ sortorder: -1 })
      .populate({ path: "productItems.fromProductId", model: "product" })
      .populate({ path: "productItems.toProductId", model: "product" })
      .populate({ path: "warehouseToId", model: "warehouse" })
      .populate({ path: "warehouseFromId", model: "warehouse" });
    if (warehouse.length > 0) {
      return res.status(200).json({ Warehouse: warehouse, status: true });
    } else {
      return res
        .status(404)
        .json({ message: "Warehouse not found", status: false });
    }
  } catch (error) {
    console.error("Error:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
};

export const viewWarehouseStock = async (req, res) => {
  try {
    const database = req.params.database;
    const warehouse = await StockUpdation.find({ database: database })
      .sort({ sortorder: -1 })
      .populate({ path: "productItems.fromProductId", model: "product" })
      .populate({ path: "productItems.toProductId", model: "product" })
      .populate({ path: "warehouseToId", model: "warehouse" })
      .populate({ path: "warehouseFromId", model: "warehouse" });
    if (warehouse.length > 0) {
      return res.status(200).json({ Warehouse: warehouse, status: true });
    } else {
      return res
        .status(404)
        .json({ message: "Warehouse not found", status: false });
    }
  } catch (error) {
    console.error("Error:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
};

export const updateWarehousetoWarehouse = async (req, res, next) => {
  try {
    const factoryId = req.params.id;
    const existingFactory = await StockUpdation.findById({ _id: factoryId });
    if (!existingFactory) {
      return res
        .status(404)
        .json({ message: "Warehouse not found", status: false });
    }
    await StockUpdation.findByIdAndUpdate(factoryId, req.body, { new: true });
    // console.log("existingFactory", existingFactory);
    for (const item of existingFactory.productItems) {
      const sourceRawProduct = await Warehouse.findOne({
        _id: existingFactory.warehouseFromId,
        "productItems.rawProductId": item.productId,
      });
      const sourceMainProduct = await Warehouse.findOne({
        _id: existingFactory.warehouseFromId,
        "productItems.productId": item.productId,
      });
      const sourceProduct = sourceMainProduct || sourceRawProduct;
      // console.log("sourceProduct", sourceProduct);
      if (sourceProduct) {
        const sourceRawProductItem = sourceProduct.productItems.find(
          (pItem) => pItem.rawProductId === item.productId
        );
        const sourceMainProductItem = sourceProduct.productItems.find(
          (pItem) => pItem.productId === item.productId
        );
        const sourceProductItem = sourceMainProductItem || sourceRawProductItem;
        // console.log("sourceProductItem", sourceProductItem);

        if (sourceProductItem) {
          const modelName = sourceProductItem.rawProductId
            ? RowProduct
            : Product;
          const product = await modelName.findOne({ _id: item.productId });
          if (product) {
            product.qty -= item.transferQty;
            await product.save();
          }
          // sourceProductItem.price = item.price;
          sourceProductItem.currentStock -= item.transferQty;
          // sourceProductItem.totalPrice -= item.totalPrice;
          sourceProductItem.pendingStock -= item.transferQty;
          sourceProduct.markModified("productItems");
          await sourceProduct.save();
          const destinationMainProduct = await Warehouse.findOne({
            _id: existingFactory.warehouseToId,
            "productItems.productId": item.destinationProductId,
          });
          const destinationRawProduct = await Warehouse.findOne({
            _id: existingFactory.warehouseToId,
            "productItems.rawProductId": item.destinationProductId,
          });
          const destinationProduct =
            destinationMainProduct || destinationRawProduct;
          // console.log("calling destinationProduct to meet", destinationProduct);
          // console.log("item.transfer", item);
          if (destinationProduct) {
            const destinationMainProductItem =
              destinationProduct.productItems.find(
                (pItem) => pItem.productId === item.destinationProductId
              );
            const destinationRawProductItem =
              destinationProduct.productItems.find(
                (pItem) => pItem.rawProductId === item.destinationProductId
              );
            const destinationProductItem =
              destinationMainProductItem || destinationRawProductItem;

            if (destinationProductItem) {
              const modelName = destinationProductItem.rawProductId
                ? RowProduct
                : Product;
              const product = await modelName.findOne({
                _id: item.destinationProductId,
              });

              if (product) {
                product.qty += item.transferQty;
                await product.save();
              }
              // console.log("destinationProductItem", destinationProductItem);
              destinationProductItem.price = item.price;
              destinationProductItem.currentStock += item.transferQty;
              // destinationProductItem.totalPrice += item.totalPrice;
              await destinationProduct.save();
              // console.log(" afterdestinationProductItem", destinationProductItem);
            }
          } else {
            item.currentStock = item.transferQty;
            await Warehouse.updateOne(
              { _id: existingFactory.warehouseToId },
              {
                $push: { productItems: item },
                $set: {
                  stockTransferDate: existingFactory.stockTransferDate,
                  transferStatus: existingFactory.transferStatus,
                  grandTotal: existingFactory.grandTotal,
                  warehouseFromId: existingFactory.warehouseFromId,
                },
              },
              { upsert: true }
            );
          }
          // await ClosingSales(item, existingFactory.warehouseFromId)
          // await ClosingPurchase(item, existingFactory.warehouseToId)
        } else {
          // return res.status(400).json({ error: 'Insufficient quantity in the source warehouse or product not found' })
        }
      } else {
        // return res.status(400).json({ error: 'Product not found in the source warehouse' });
      }
    }
    return res
      .status(200)
      .json({ message: "status updated successfull!", status: true });
  } catch (err) {
    console.error(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};
// doubt
export const viewProductInWarehouse = async (req, res, next) => {
  try {
    const warehouse = await Warehouse.findById(req.params.id).populate({
      path: "productItems.productId",
      model: "product",
    });
    if (!warehouse) {
      return res.status(400).json({ message: "Not Found", status: true });
    }
    const productDetails = warehouse.productItems.map((item) => {
      return {
        productId: item.productId._id,
        created_by: item.productId.created_by,
        Product_Title: item.productId.Product_Title,
        Size: item.productId.Size,
        discount: item.productId.discount,
        HSN_Code: item.productId.HSN_Code,
        "GST Rate": item.productId["GST Rate"],
        Product_Desc: item.productId.Product_Desc,
        Product_MRP: item.productId.Product_MRP,
        MIN_stockalert: item.productId.MIN_stockalert,
        warehouse: item.productId.warehouse,
        SubCategory: item.productId.SubCategory,
        Unit: item.productId.Unit,
        Warehouse_name: item.productId.Warehouse_name,
        createdAt: item.productId.createdAt,
        updatedAt: item.productId.updatedAt,
        unitType: item.unitType,
        transferQty: item.transferQty,
        price: item.price,
        totalPrice: item.totalPrice,
        _id: item._id,
      };
    });
    return res.status(200).json(productDetails);
  } catch (err) {
    console.error(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};
//-------------------------------------------------------------
export const saveDamageItem1 = async (req, res, next) => {
  try {
    const warehouse = await Warehouse.findOne({ _id: req.body.warehouse });
    if (warehouse) {
      const newSubCategory = {
        productId: req.body.productId,
        unitType: req.body.unitType,
        transferQty: req.body.transferQty,
        Size: req.body.Size,
        currentStock: req.body.currentStock,
        price: req.body.price,
        totalPrice: req.body.totalPrice,
        demagePercentage: req.body.demagePercentage,
        reason: req.body.reason,
        typeStatus: req.body.typeStatus,
      };

      warehouse.typeStatus = req.body.typeStatus;
      warehouse.damageItem.push(newSubCategory);
      const savedDamageItem = await warehouse.save();
      return res.status(200).json({
        message: "damageItem saved successfully",
        status: true,
        warehouse: savedDamageItem,
      });
    } else {
      return res
        .status(404)
        .json({ message: "damageItem not found", status: false });
    }
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error, status: false });
  }
};
export const saveDamageItem = async (req, res, next) => {
  try {
    const warehouse = await Warehouse.findOne({ _id: req.body.warehouse });
    if (!warehouse) {
      return res
        .status(404)
        .json({ message: "Warehouse not found", status: false });
    }
    const existingProduct = warehouse.productItems.find(
      (item) => item.productId.toString() === req.body.productId.toString()
    );

    if (existingProduct) {
      existingProduct.damageItem = {
        productId: req.body.productId,
        unitType: req.body.unitType,
        transferQty: req.body.transferQty,
        size: req.body.size,
        currentStock: req.body.currentStock,
        price: req.body.price,
        totalPrice: req.body.totalPrice,
        damagePercentage: req.body.damagePercentage,
        reason: req.body.reason,
        typeStatus: req.body.typeStatus,
      };
      existingProduct.currentStock = req.body.currentStock;
      warehouse.typeStatus = req.body.typeStatus;
      const savedWarehouse = await warehouse.save();
      return res.status(200).json({
        message: "Damage item saved successfully",
        status: true,
        warehouse: savedWarehouse,
      });
    } else {
      return res
        .status(404)
        .json({ message: "product not found in warehouse", status: false });
    }
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ error: "Internal server error", status: false });
  }
};
export const updateDamageItem = async (req, res, next) => {
  try {
    const warehouse = await Warehouse.findOne({ _id: req.body.warehouse });
    if (!warehouse) {
      return res
        .status(404)
        .json({ message: "Warehouse not found", status: false });
    }
    const existingProduct = warehouse.productItems.find(
      (item) => item.productId === req.body.productId
    );
    if (!existingProduct) {
      return res
        .status(404)
        .json({ message: "Product not found", status: false });
    }
    existingProduct.damageItem = {
      productId: req.body.productId || existingProduct.damageItem.productId,
      transferQty:
        req.body.transferQty || existingProduct.damageItem.transferQty,
      currentStock:
        req.body.currentStock || existingProduct.damageItem.currentStock,
      price: req.body.price || existingProduct.damageItem.price,
      totalPrice: req.body.totalPrice || existingProduct.damageItem.totalPrice,
      damagePercentage:
        req.body.damagePercentage ||
        existingProduct.damageItem.damagePercentage,
      reason: req.body.reason || existingProduct.damageItem.reason,
      typeStatus: req.body.typeStatus || existingProduct.damageItem.typeStatus,
    };
    existingProduct.currentStock =
      req.body.currentStock || existingProduct.currentStock;
    warehouse.typeStatus = req.body.typeStatus;
    const savedWarehouse = await warehouse.save();
    return res.status(200).json({
      message: "Damage item updated successfully",
      status: true,
      warehouse: savedWarehouse,
    });
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ error: "Internal server error", status: false });
  }
};
export const deletedamageItem = async (req, res) => {
  try {
    const { warehouseId, damageItemId } = req.params;
    const warehouse = await Warehouse.findById(warehouseId);
    if (!warehouse) {
      return res
        .status(404)
        .json({ message: "warehouse not found", status: false });
    }
    warehouse.damageItem = warehouse.damageItem.filter(
      (sub) => sub._id.toString() !== damageItemId
    );
    const updatedDamageItem = await warehouse.save();
    return res.status(200).json({
      message: "damageItem deleted successfully",
      status: true,
      warehouse: updatedDamageItem,
    });
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};
export const getDamageItems = async (req, res, next) => {
  try {
    const warehouseId = req.params.id;
    const warehouse = await Warehouse.findOne({ _id: warehouseId }).populate({
      path: "damageItem.productId",
      model: "product",
    });
    if (!warehouse) {
      return res
        .status(404)
        .json({ message: "Warehouse not found", status: false });
    }
    const damageItems = warehouse.damageItem;
    if (!damageItems || damageItems.length === 0) {
      return res
        .status(404)
        .json({ message: "No damage items found", status: false });
    }
    const resultArray = damageItems.map((item) => ({
      warehouse: {
        _id: warehouse._id,
        warehouseName: warehouse.warehouseName,
        // lastName: warehouse.lastName,
        typeStatus: warehouse.typeStatus,
      },
      damageItem: {
        productId: {
          _id: item.productId._id,
          Product_Title: item.productId.Product_Title,
        },
        _id: item._id,
        unitType: item.unitType,
        transferQty: item.transferQty,
        Size: item.Size,
        currentStock: item.currentStock,
        price: item.price,
        totalPrice: item.totalPrice,
        demagePercentage: item.demagePercentage,
        reason: item.reason,
        typeStatus: item.typeStatus,
      },
    }));

    return res.status(200).json({ damageItems: resultArray, status: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message, status: false });
  }
};
export const updateTypeStatus = async (req, res, next) => {
  try {
    const warehouseId = req.params.id;
    const newTypeStatus = req.body.typeStatus;
    const updatedWarehouse = await Warehouse.findOneAndUpdate({
      _id: warehouseId,
    });
    if (!updatedWarehouse) {
      return res
        .status(404)
        .json({ message: "Warehouse not found", status: false });
    }
    const damageItem = updatedWarehouse.damageItem.find(
      (item) => item.productId.toString() === req.params.productId
    );
    if (damageItem) {
      (damageItem.typeStatus = newTypeStatus || damageItem.typeStatus),
        (damageItem.damagePercentage =
          req.body.damagePercentage || damageItem.damagePercentage),
        (damageItem.reason = req.body.reason || damageItem.reason);
      await updatedWarehouse.save();
    }
    return res.status(200).json({ warehouse: updatedWarehouse, status: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message, status: false });
  }
};
//--------------------------------------------------------------------------
export const ViewAllWarehouse1 = async () => {
  try {
    let array = [];
    const ware = await Warehouse.find({}).sort({ sortorder: -1 }).select("_id");
    if (!ware) {
      // return res.status(404).json({ message: "Not Found", status: false })
    }
    for (let id of ware) {
      let userData = await Warehouse.findById({ _id: id._id }).sort({
        sortorder: -1,
      });
      const {
        _id,
        warehouseName,
        address,
        mobileNo,
        landlineNumber,
        productItems,
        damageItem,
        database,
      } = userData;
      // const stocks = await ClosingStocks(id._id, productItems)
      const warehouse = {
        warehouseId: _id,
        warehouseName: warehouseName,
        mobileNumber: mobileNo,
        landlineNumber: landlineNumber,
        address: address,
        productItems: productItems,
        damageItem: damageItem,
        database: database,
        closingStatus: "closing",
      };
      if (warehouse) {
        // array.push(warehouse)
        const stock = await Stock.create(warehouse);
      }
    }
    // }
    await deleteModel();
    // return res.status(200).json({ message: "data saved successful", status: true });
  } catch (err) {
    console.error(err);
    // return res.status(500).json({ error: "Internal Server Error", status: false });
  }
};
export const viewStockClosingWarehouse = async (req, res, next) => {
  try {
    const warehouse = await Stock.find({ database: req.params.database })
      .sort({ sortorder: -1 })
      .populate({ path: "productItems.productId", model: "product" })
      .populate({ path: "warehouseId", model: "warehouse" });
    return warehouse.length > 0
      ? res.status(200).json({ Warehouse: warehouse, status: true })
      : res.status(404).json({ message: "Not Found", status: false });
  } catch (err) {
    console.log(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};
export const viewOpeningStockWarehouse = async (req, res, next) => {
  try {
    let opening = [];
    const currentDate = new Date();
    const warehouse = await Stock.find({})
      .sort({ sortorder: -1 })
      .populate({ path: "productItems.productId", model: "product" });
    for (let ware of warehouse) {
      ware.openingStatus = "opening";
      ware.Openingdate = currentDate;
      const openingWarehouse = await ware.save();
      opening.push(openingWarehouse);
    }
    return opening.length > 0
      ? res.status(200).json({ Warehouse: opening, status: true })
      : res.status(404).json({ message: "Not Found", status: false });
  } catch (err) {
    console.log(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};
// my code
export const ViewOverDueStock1 = async (req, res, next) => {
  try {
    const currentDate = moment();
    const startOfLastMonth = currentDate.clone().subtract(30, "days");
    const productsNotOrderedLastMonth = await Product.find({
      status: "Active",
      createdAt: { $lt: startOfLastMonth.toDate() },
    });
    if (
      !productsNotOrderedLastMonth ||
      productsNotOrderedLastMonth.length === 0
    ) {
      return res
        .status(404)
        .json({ message: "No products found", status: false });
    }
    const allOrderedProducts = await CreateOrder.find({
      createdAt: { $gte: startOfLastMonth.toDate() },
    }).distinct("orderItems");
    let allProduct = [];
    for (let item of productsNotOrderedLastMonth) {
      const wasOrderedLastMonth = await allOrderedProducts.find(
        (orderedItem) =>
          orderedItem.productId.toString() === item._id.toString()
      );
      if (!wasOrderedLastMonth) {
        const warehouse = await Warehouse.findById(item.warehouse);
        if (warehouse) {
          const qty = warehouse.productItems.find(
            (item) => item.productId.toString() === item._id.toString()
          );
          if (qty) {
            let pro = {
              item: item,
              Qty: qty.currentStock,
            };
            allProduct.push(pro);
          } else {
            allProduct.push(item);
            console.error(`Product with ID ${item._id} not found in warehouse`);
          }
        } else {
          console.error(`Warehouse with ID ${item.warehouse} not found`);
        }
      }
    }
    return res.status(200).json({ allProduct, status: true });
  } catch (err) {
    console.error(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};

export const ViewOverDueStock = async (req, res, next) => {
  try {
    const allProduct = [];
    const currentDate = moment();
    const startOfLastMonth = currentDate.clone().subtract(30, "days");
    const productsNotOrderedLastMonth = await Product.find({
      database: req.params.database,
      status: "Active",
      createdAt: { $lt: startOfLastMonth.toDate() },
    })
      .populate({ path: "partyId", model: "customer" })
      .populate({ path: "warehouse", model: "warehouse" });
    if (
      !productsNotOrderedLastMonth ||
      productsNotOrderedLastMonth.length === 0
    ) {
      return res
        .status(404)
        .json({ message: "No products found", status: false });
    }
    const orderedProductsLastMonth = await CreateOrder.find({
      database: req.params.database,
      createdAt: { $gte: startOfLastMonth.toDate() },
    }).distinct("orderItems");
    const orderedProductIdsLastMonth = orderedProductsLastMonth.map(
      (orderItem) => orderItem.productId.toString()
    );
    const productsToProcess = productsNotOrderedLastMonth.filter(
      (product) => !orderedProductIdsLastMonth.includes(product._id.toString())
    );
    // const warehouseIds = productsToProcess.map(product => product.warehouse);
    // const warehouses = await Warehouse.find({ _id: { $in: warehouseIds } });
    for (let item of productsToProcess) {
      let partyId = "";
      let days = 0;
      const purchase = await PurchaseOrder.find({
        "orderItems.productId": item._id.toString(),
      })
        .sort({ sortorder: -1 })
        .populate({ path: "partyId", model: "customer" });

      if (purchase.length > 0) {
        partyId = purchase[purchase.length - 1].partyId.CompanyName;
      }
      const lastDate = item.salesDate || item.createdAt;
      const lastOrderDate = new Date(lastDate);
      const currentDates = new Date();
      const timeDifference = currentDates - lastOrderDate;
      days = Math.floor(timeDifference / (1000 * 60 * 60 * 24));
      const products = {
        product: item,
        overDue: days,
        // supplierName: partyId
      };

      allProduct.push(products);
    }
    return res.status(200).json({ allProduct, status: true });
  } catch (err) {
    console.error(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};
export const ViewDeadParty = async (req, res, next) => {
  try {
    let days = 0;
    const Parties = [];
    const userId = req.params.id;
    const database = req.params.database;
    const currentDate = moment();
    const startOfLastMonth = currentDate.clone().subtract(30, "days");

    const hierarchy = await Customer.find({
      database: database,
      status: "Active",
      leadStatusCheck: "false",
      createdAt: { $lt: startOfLastMonth },
    })
      .populate({ path: "created_by", model: "user" })
      .populate({ path: "category", model: "customerGroup" });

    const allOrderedParties = await CreateOrder.find({
      database: database,
      createdAt: { $gte: startOfLastMonth.toDate() },
    });
    let allParty = [];
    let result = [];
    for (let item of hierarchy) {
      const party = allOrderedParties.find(
        (items) => items.partyId.toString() === item._id.toString()
      );
      if (!party) {
        allParty.push(item);
      }
    }
    let lastDays = "";
    for (let id of allParty) {
      // const payment = await Receipt.find({ type: "receipt", partyId: id._id })
      // if (payment.length > 0) {
      //     const lastPayment = payment[payment.length - 1]
      //     lastDays = lastPayment.createdAt;
      // } else {
      //     lastDays = "0"
      // }
      let purchaseDate = "";
      const purchase = await PurchaseOrder.find({ partyId: id._id.toString() })
        .sort({ sortorder: -1 })
        .populate({ path: "partyId", model: "customer" });
      if (purchase.length > 0) {
        purchaseDate = purchase[purchase.length - 1].createdAt;
        const lastDate = purchaseDate;
        const lastOrderDate = new Date(lastDate);
        const currentDates = new Date();
        const timeDifference = currentDates - lastOrderDate;
        days = Math.floor(timeDifference / (1000 * 60 * 60 * 24));
      }
      const products = {
        Party: id,
        purchaseDate: purchaseDate,
        days: days,
      };
      Parties.push(products);
      days = 0;
      // const party = await partyHierarchy(id.created_by, database);
      // const resultItem = { id, party, lastDays };
      // result.push(resultItem);
    }
    return res.status(200).json({ Parties: Parties, status: true });
  } catch (err) {
    console.error(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};
export const ViewDeadParty1 = async (req, res, next) => {
  try {
    const Parties = [];
    const userId = req.params.id;
    const database = req.params.database;
    const currentDate = moment();
    const startOfLastMonth = currentDate.clone().subtract(30, "days");
    const hierarchy = await Customer.find({
      database: database,
      status: "Active",
      leadStatusCheck: "false",
      createdAt: { $lt: startOfLastMonth },
    })
      .populate({ path: "created_by", model: "user" })
      .populate({ path: "category", model: "customerGroup" })
      .lean();
    const allOrderedParties = await CreateOrder.find({
      database: database,
      createdAt: { $gte: startOfLastMonth.toDate() },
    }).lean();
    const receiptMap = {};
    // await Promise.all(hierarchy.map(async (item) => {
    //     const payment = await Receipt.findOne({ type: "receipt", partyId: item._id }).sort({ createdAt: -1 }).lean();
    //     receiptMap[item._id] = payment ? payment.createdAt : "0";
    // }));
    // const result = await Promise.all(hierarchy.map(async (item) => {
    //     const party = await partyHierarchy(item.created_by, database);
    //     return { id: item, party: party, lastDays: receiptMap[item._id] };
    // }));
    for (let item of hierarchy) {
      let purchaseDate = "";
      const purchase = await PurchaseOrder.find({
        partyId: item._id.toString(),
      })
        .sort({ sortorder: -1 })
        .populate({ path: "partyId", model: "customer" });
      if (purchase.length > 0) {
        purchaseDate = purchase[purchase.length - 1].createdAt;
      }
      const products = {
        Party: item,
        purchaseDate: purchaseDate,
      };

      Parties.push(products);
    }

    return res.status(200).json({ Parties: Parties, status: true });
  } catch (err) {
    console.error(err);
    return res
      .status(500)
      .json({ error: "Internal Server Error", status: false });
  }
};

export const partyHierarchy = async function partyHierarchy(
  userId,
  database,
  processedIds = new Set()
) {
  try {
    if (processedIds.has(userId)) {
      return [];
    }
    processedIds.add(userId);
    const user = await User.findOne({
      _id: userId,
      database: `${database}`,
    }).lean();
    if (!user) {
      return [];
    }
    const createdByUserId = user.created_by;
    if (!createdByUserId) {
      return [user];
    }
    const parentResults = await partyHierarchy(
      createdByUserId,
      database,
      processedIds
    );
    return [user, ...parentResults];
  } catch (error) {
    console.error("Error in getCustomerHierarchy:", error);
    throw error;
  }
};
export const ViewAllWarehouse = async () => {
  try {
    let array = [];
    const ware = await Warehouse.find({}).sort({ sortorder: -1 }).select("_id");
    if (!ware) {
      // return res.status(404).json({ message: "Not Found", status: false })
    }
    for (let id of ware) {
      let userData = await Warehouse.findById({ _id: id._id })
        .sort({ sortorder: -1 })
        .populate({ path: "productItems.productId", model: "product" });
      const {
        _id,
        warehouseName,
        address,
        mobileNo,
        landlineNumber,
        productItems,
        damageItem,
        database,
      } = userData;
      const stocks = await ClosingStocks(id._id, productItems);
      const warehouse = {
        warehouseId: _id,
        warehouseName: warehouseName,
        mobileNumber: mobileNo,
        landlineNumber: landlineNumber,
        address: address,
        productItems: stocks,
        damageItem: damageItem,
        database: database,
        closingStatus: "closing",
      };
      if (warehouse) {
        const stock = await Stock.create(warehouse);
      }
    }
    // }
    await deleteModel();
    // return res.status(200).json({ message: "data saved successful", status: true });
  } catch (err) {
    console.error(err);
    // return res.status(500).json({ error: "Internal Server Error", status: false });
  }
};
export const ClosingStocks = async (warehouse, productItem) => {
  try {
    const gstDetails = [];
    let cgstRate = 0;
    let igstRate = 0;
    let tax = 0;
    let pQty = 0;
    let pRate = 0;
    let pBAmount = 0;
    let pTaxRate = 0;
    let pTotal = 0;
    let sQty = 0;
    let sRate = 0;
    let sBAmount = 0;
    let sTaxRate = 0;
    let sTotal = 0;
    for (let item of productItem) {
      const stock = await ClosingStock.findOne({
        warehouseId1: warehouse,
        productId: item.productId._id.toString(),
      });
      if (stock) {
        pQty = stock.pQty || 0;
        pRate = stock.pRate || 0;
        pBAmount = stock.pBAmount || 0;
        pTaxRate = stock.pTaxRate || 0;
        pTotal = stock.pTotal || 0;
        sQty = stock.sQty || 0;
        sRate = stock.sRate || 0;
        sBAmount = stock.sBAmount || 0;
        sTaxRate = stock.sTaxRate || 0;
        sTotal = stock.sTotal || 0;
      }
      const rate = item.gstPercentage / 2;
      if (item.igstTaxType === false) {
        cgstRate = (item.currentStock * item.price * rate) / 100;
        tax = cgstRate * 2;
      } else {
        igstRate = (item.currentStock * item.price * item.gstPercentage) / 100;
        tax = igstRate;
      }
      const gst = {
        productId: item.productId._id.toString(),
        unitType: item.unitType,
        Size: item.Size,
        currentStock: item.currentStock,
        transferQty: item.transferQty,
        price: item.price,
        totalPrice: item.totalPrice,
        pendingStock: item.pendingStock,
        igstTaxType: item.igstTaxType,
        gstPercentage: item.gstPercentage,
        damageItem: item.damageItem,
        cQty: item.currentStock || 0,
        cRate: item.price || 0,
        cBAmount: item.totalPrice || 0,
        cTaxRate: tax || 0,
        cTotal: item.totalPrice + tax || 0,
        pQty: pQty || 0,
        pRate: pRate || 0,
        pBAmount: pBAmount || 0,
        pTaxRate: pTaxRate || 0,
        pTotal: pTotal || 0,
        sQty: sQty || 0,
        sRate: sRate || 0,
        sBAmount: sBAmount || 0,
        sTaxRate: sTaxRate || 0,
        sTotal: sTotal || 0,
      };
      gstDetails.push(gst);
      pQty = 0;
      pRate = 0;
      pBAmount = 0;
      pTaxRate = 0;
      pTotal = 0;
      sQty = 0;
      sRate = 0;
      sBAmount = 0;
      sTaxRate = 0;
      sTotal = 0;
    }
    return gstDetails;
  } catch (err) {
    console.log(err);
  }
};
export const deleteModel = async () => {
  try {
    await ClosingStock.deleteMany({});
    return true;
  } catch (error) {
    console.error("Error deleting data:", error);
  }
};
// InWard And OutWard
export const ClosingPurchase = async (orderItem, warehouse) => {
  try {
    let cgstRate = 0;
    let sgstRate = 0;
    let igstRate = 0;
    let tax = 0;
    const rate = parseInt(orderItem.gstPercentage) / 2;
    if (orderItem.igstTaxType === false) {
      cgstRate = (orderItem.transferQty * orderItem.price * rate) / 100;
      sgstRate = (orderItem.transferQty * orderItem.price * rate) / 100;
      tax = cgstRate + sgstRate;
    } else {
      igstRate =
        (orderItem.transferQty *
          orderItem.price *
          parseInt(orderItem.gstPercentage)) /
        100;
      tax = igstRate;
    }
    // tax = (orderItem.igstRate + orderItem.cgstRate + orderItem.sgstRate)
    const stock = await ClosingStock.findOne({
      warehouseId1: warehouse,
      productId: orderItem.productId,
    });
    if (stock) {
      stock.pQty += orderItem.transferQty;
      stock.pRate += orderItem.price;
      stock.pBAmount += orderItem.totalPrice;
      stock.pTaxRate += tax;
      stock.pTotal += orderItem.totalPrice + tax;
      await stock.save();
    } else {
      const closing = ClosingStock({
        warehouseId1: warehouse,
        productId: orderItem.productId,
        pQty: orderItem.transferQty,
        pRate: orderItem.price,
        pBAmount: orderItem.totalPrice,
        pTaxRate: tax,
        pTotal: orderItem.totalPrice + tax,
      });
      await closing.save();
    }
    return true;
  } catch (err) {
    console.log(err);
  }
};
export const ClosingSales = async (orderItem, warehouse) => {
  try {
    let cgstRate = 0;
    let sgstRate = 0;
    let igstRate = 0;
    let tax = 0;
    const rate = parseInt(orderItem.gstPercentage) / 2;
    if (orderItem.igstTaxType === false) {
      cgstRate = (orderItem.transferQty * orderItem.price * rate) / 100;
      sgstRate = (orderItem.transferQty * orderItem.price * rate) / 100;
      tax = cgstRate + sgstRate.sgstRate;
    } else {
      igstRate =
        (orderItem.transferQty *
          orderItem.price *
          parseInt(orderItem.gstPercentage)) /
        100;
      tax = igstRate;
    }
    // tax = (orderItem.igstRate + orderItem.cgstRate + orderItem.sgstRate)
    const stock = await ClosingStock.findOne({
      warehouseId1: warehouse,
      productId: orderItem.productId,
    });
    if (stock) {
      stock.sQty += orderItem.transferQty;
      stock.sRate += orderItem.price;
      stock.sBAmount += orderItem.totalPrice;
      stock.sTaxRate += tax;
      stock.sTotal += orderItem.totalPrice + tax;
      await stock.save();
    } else {
      const closing = ClosingStock({
        warehouseId1: warehouse,
        productId: orderItem.productId,
        sQty: orderItem.transferQty,
        sRate: orderItem.price,
        sBAmount: orderItem.totalPrice,
        sTaxRate: tax,
        sTotal: orderItem.totalPrice + tax,
      });
      await closing.save();
    }
    return true;
  } catch (err) {
    console.log(err);
  }
};
