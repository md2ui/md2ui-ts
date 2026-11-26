<!-- The Burger Shop demo's home page (md2ui-burguer-shop), as its backend/pages.py home()
     writes it from the mock shop's data. Photos: Unsplash, credited in that repo's IMAGES.md. -->

# {#headline-1}

___
[
**⭐** __4.8__ _from 12,500+ happy customers_
___Juicy burgers at your door___
Smashed to order and delivered in about 20 minutes.
+++
[Order now](agent:catalog) *[See offers](agent:offers)*
]
||| 1 >
![Juicy burgers at your door](https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=900&md2ui.aspect_ratio=4:3&md2ui.min_width=260&md2ui.corner_radius=24)
|||1
___
***

### {#offer-1}
[
_Irresistibly tasty_
___Made fresh, served hot___
`Up to 40% off`
**[Order now](agent:offer?id=made-fresh)**
]
||| 1
![Made fresh, served hot](https://images.unsplash.com/photo-1776260486895-a35357e2505b?w=600&md2ui.aspect_ratio=1:1&md2ui.max_width=88&md2ui.min_width=88&md2ui.corner_radius=44)
|||0

### {#offer-2}
[
_Limited time_
___Loaded beef burgers___
`Up to 30% off`
**[Order now](agent:offer?id=loaded-beef)**
]
||| 1
![Loaded beef burgers](https://images.unsplash.com/photo-1530554764233-e79e16c91d08?w=600&md2ui.aspect_ratio=1:1&md2ui.max_width=88&md2ui.min_width=88&md2ui.corner_radius=44)
|||0

### {#offer-3}
[
_Combo deal_
___Burger, fries and a soda___
`$16.90`
**[Get the box](agent:offer?id=box-deal)**
]
||| 1
![Burger, fries and a soda](https://images.unsplash.com/photo-1763689389824-dd2cea2e5772?w=600&md2ui.aspect_ratio=1:1&md2ui.max_width=88&md2ui.min_width=88&md2ui.corner_radius=44)
|||0

***

## Your orders ... [`See all`](agent:orders) {#shop-section-1}

- [
  🏁 | __Last order BS-1040__ ... **$30.80**
  _Nov 14 • 4 items • Classic Smash, Bacon BBQ and more_ ... **`Delivered`**
  ](agent:order-status?id=BS-1040)

#### 
🔁 | __Fancy your usual again?__ : _Classic Smash, Bacon BBQ, Crispy Fries and Strawberry Shake_ ... _[Order again](agent:reorder?id=BS-1040)_

***


## Today's offers {#shop-section-3}

- ![Bacon BBQ](https://images.unsplash.com/photo-1586190848861-99aa4a171e90?w=200&md2ui.max_width=64&md2ui.aspect_ratio=1:1&md2ui.corner_radius=16) | [`Bacon BBQ`](agent:product?id=bacon-bbq) : `🔥 Offer` : **$11.90** ~~$13.90~~ ... ~~__[➖](agent:cart-remove?id=bacon-bbq)__~~ | **0** | __[➕](agent:cart-add?id=bacon-bbq)__
- ![Sunset Crunch](https://images.unsplash.com/photo-1603064752734-4c48eff53d05?w=200&md2ui.max_width=64&md2ui.aspect_ratio=1:1&md2ui.corner_radius=16) | [`Sunset Crunch`](agent:product?id=sunset-crunch) : `🔥 Offer` : **$9.90** ~~$11.90~~ ... ~~__[➖](agent:cart-remove?id=sunset-crunch)__~~ | **0** | __[➕](agent:cart-add?id=sunset-crunch)__
- ![Burger Box Combo](https://images.unsplash.com/photo-1763689389824-dd2cea2e5772?w=200&md2ui.max_width=64&md2ui.aspect_ratio=1:1&md2ui.corner_radius=16) | [`Burger Box Combo`](agent:product?id=burger-box) : `🔥 Offer` : **$16.90** ~~$19.90~~ ... ~~__[➖](agent:cart-remove?id=burger-box)__~~ | **0** | __[➕](agent:cart-add?id=burger-box)__

___

## Recommended for you ... [`View more`](agent:catalog) {#shop-section-2}

_Picked from your past orders_

### 
[
![
`👑 Chef's Pick` ... __[🤍](agent:like?id=classic-smash)__
+++++
](https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&md2ui.aspect_ratio=5:4)
__Classic Smash__ ... ___$9.50___
**⭐** 4.8 _(1,240)_ | **⏱️** _15–20 min_
---
_690 kcal_ ... ~~__[➖](agent:cart-remove?id=classic-smash)__~~ | **0** | __[➕](agent:cart-add?id=classic-smash)__
](agent:product?id=classic-smash)

### 
[
![
`✨ New` ... __[🤍](agent:like?id=double-pickle)__
+++++
](https://images.unsplash.com/photo-1607013251379-e6eecfffe234?w=800&md2ui.aspect_ratio=5:4)
__Double Cheese & Pickle__ ... ___$12.50___
**⭐** 4.7 _(86)_ | **⏱️** _15–20 min_
---
_940 kcal_ ... ~~__[➖](agent:cart-remove?id=double-pickle)__~~ | **0** | __[➕](agent:cart-add?id=double-pickle)__
](agent:product?id=double-pickle)

### 
[
![
`✨ New` ... __[🤍](agent:like?id=smokehouse)__
+++++
](https://images.unsplash.com/photo-1767065703793-7012f5fced19?w=800&md2ui.aspect_ratio=5:4)
__Smokehouse__ ... ___$11.50___
**⭐** 4.6 _(74)_ | **⏱️** _20–25 min_
---
_860 kcal_ ... ~~__[➖](agent:cart-remove?id=smokehouse)__~~ | **0** | __[➕](agent:cart-add?id=smokehouse)__
](agent:product?id=smokehouse)

***

... [View more burgers](agent:catalog?category=burgers) ...

___

+++

## ... What are you craving? ... {#shop-section-4}

+++

... *[🔥 Something spicy](agent:catalog?filter=spicy)* *[🍔 Best sellers](agent:catalog?sort=popular)* *[🥤 Shakes](agent:catalog?category=shakes)* *[🍟 Sides](agent:catalog?category=sides)* *[🏷️ Under $10](agent:catalog?max_price=10)* ...
