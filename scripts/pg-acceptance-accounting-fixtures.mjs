// Fixed synthetic accounting witnesses only. No DB, subprocess or network.
import { makeSyntheticRows } from "./pg-acceptance-ci-fixtures.mjs";

export const ACCOUNTING_CASES = Object.freeze([
  Object.freeze({ id:"positive", exitCode:0, matched:3, drift:0, noOrder:1, unverified:0 }),
  Object.freeze({ id:"wrong-balance", exitCode:1, matched:2, drift:1, noOrder:1, unverified:0 }),
  Object.freeze({ id:"legacy-organization", exitCode:1, matched:1, drift:0, noOrder:1, unverified:2 }),
]);

export function makeAccountingRows(id) {
  if (!ACCOUNTING_CASES.some(c => c.id === id)) throw Error("unknown synthetic accounting case");
  const rows = makeSyntheticRows("snapshot");
  const [a,b] = rows.customers;
  const [orderA,orderB] = rows.orders;
  const [receiptA,receiptB] = rows.collections;

  // Distinct, valid deferred ledgers in two organizations.
  orderB.paymentMethod="CHEQUE";
  orderB.subtotal=180000;orderB.total=180000;
  orderB.items=orderB.items.map(item=>({...item,unitPrice:180000,total:180000}));
  receiptB.amount=40000;b.balance=140000;
  rows.products[1].price=180000;

  const newCustomer=(base,id,name,balance)=>({...base,id,code:"synthetic-accounting-"+name,
    name:"synthetic-accounting-"+name,balance});
  const paid=newCustomer(a,23,"paid-history",0);
  const opening=newCustomer(b,24,"opening-no-order",7000);
  rows.customers.push(paid,opening);

  const newOrder=(id,customer,method,total,status=orderA.status,deletedAt=null)=>{
    const owner=customer.organizationId===a.organizationId?orderA:orderB;
    return {...owner,id,code:"synthetic-accounting-order-"+id,
      customerId:customer.id,customerName:customer.name,visitId:null,
      paymentMethod:method,subtotal:total,discount:0,vatRate:0,vatAmount:0,total,
      status,deletedAt,items:[{...owner.items[0],quantity:1,unitPrice:total,total}]};
  };
  rows.orders.push(
    newOrder(201,a,"CASH",10000),
    newOrder(202,a,"CARD",15000),
    newOrder(203,a,"CREDIT",7000,"لغو شده"),
    newOrder(204,a,"CREDIT",9000,orderA.status,orderA.createdAt),
    newOrder(205,paid,"CASH",11000),
    newOrder(206,paid,"CARD",13000),
  );
  const newReceipt=(id,amount,status,deletedAt=null)=>({...receiptA,id,
    code:"synthetic-accounting-receipt-"+id,amount,status,deletedAt});
  rows.collections.push(newReceipt(301,7000,"PENDING"),newReceipt(302,5000,"CLEARED",receiptA.createdAt));

  // Ordinary negative accounting witness, and separate missing-org legacy witness.
  // They are never used against anything except the existing synthetic acceptance target.
  if (id==="wrong-balance") paid.balance=1;
  if (id==="legacy-organization") {
    rows.orders.find(row=>row.id===201).organizationId=null;
    receiptB.organizationId=null;
  }
  return rows;
}
