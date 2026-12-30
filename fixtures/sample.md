# Heading one with `code` and *emphasis*

Setext heading
--------------

A paragraph with **bold text**, *italic text*, ***both***, ~~strike~~, `inline code`,
a [link text](https://example.com "title"), an ![image](./pic.png), a <span>raw tag</span>
and an autolink <https://example.org>. **Bold with `code inside` and [a link](#x)** too.

## Lists

- plain item
- item with **bold** and `code`
  - nested item with a [link](https://example.com)
  - [ ] unchecked task
  - [x] checked task
1. first ordered
2. second ordered with *emphasis*

> A block quote with **bold**, `code`
> and a second line.
>
> - a list inside the quote

### Code

```rust
fn main() {
    let x: u32 = 42; // comment
    println!("{x}");
}
```

```json
{ "key": [1, true, null] }
```

    indented code block

| Column | Other |
|--------|:-----:|
| `a`    | **b** |

---

Reference [link][ref] and footnote[^1].

[ref]: https://example.com/ref "Reference"
[^1]: The footnote text.

<!-- an html comment -->
<details><summary>More</summary>Hidden &amp; escaped \* text</details>
